import { useCallback, useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { HostGameEngine } from '../services/hostGameEngine';
import { AdminTelemetryPublisher } from '../services/adminTelemetry';
import { createNetworkService } from '../services/networkService';
import type { INetworkTransport } from '../services/networkTypes';
import type {
  AnnouncementEvent,
  ClientToHostMessage,
  GamePhase,
  HostToClientMessage,
  SanitizedGameState,
} from '../types/game';
import { isValidRoomCode, normalizeRoomCode } from '../utils/roomCode';
import {
  clearStoredSession,
  generatePlayerId,
  getLastPseudo,
  initTabSession,
  saveLastPseudo,
  saveStoredSession,
  type StoredSession,
} from '../utils/sessionUtils';
import { soundEffects } from '../utils/soundEffects';

export interface ProposalSubmitResult {
  ok: boolean;
  error?: string;
}

export function useGameManager() {
  const [gameState, setGameState] = useState<SanitizedGameState | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectionStatusText, setConnectionStatusText] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastEvent, setToastEvent] = useState<AnnouncementEvent | null>(null);
  const [hostClosedReason, setHostClosedReason] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(() => soundEffects.isMuted());
  const [restorableSession, setRestorableSession] = useState<StoredSession | null>(() =>
    initTabSession()
  );
  const [defaultPseudo, setDefaultPseudo] = useState<string>(() => getLastPseudo());

  const transportRef = useRef<INetworkTransport | null>(null);
  const hostEngineRef = useRef<HostGameEngine | null>(null);
  const adminTelemetryRef = useRef<AdminTelemetryPublisher | null>(null);
  const playerIdRef = useRef<string>(generatePlayerId());
  const roleRef = useRef<'host' | 'client' | null>(null);

  const autoResultsTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const prevEventIdRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<GamePhase | null>(null);
  const prevTargetKeyRef = useRef<string | null>(null);
  const prevSubmittedCountRef = useRef<number>(0);

  const pendingProposalResolverRef = useRef<((res: ProposalSubmitResult) => void) | null>(null);

  const clearTimers = useCallback(() => {
    if (autoResultsTimerRef.current !== null) {
      window.clearTimeout(autoResultsTimerRef.current);
      autoResultsTimerRef.current = null;
    }
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  const applyIncomingState = useCallback((nextState: SanitizedGameState) => {
    setGameState(nextState);

    if (roleRef.current) {
      const selfPlayer = nextState.players.find((p) => p.id === nextState.viewerId);
      if (selfPlayer) {
        saveStoredSession({
          playerId: nextState.viewerId,
          pseudo: selfPlayer.pseudo,
          roomCode: nextState.roomCode,
          role: roleRef.current,
          phase: nextState.phase,
          updatedAt: Date.now(),
        });
      }
    }

    // Sons et confettis sur les transitions d'événements
    if (nextState.lastEvent && nextState.lastEvent.id !== prevEventIdRef.current) {
      prevEventIdRef.current = nextState.lastEvent.id;
      setToastEvent(nextState.lastEvent);

      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToastEvent(null);
      }, 4500);

      if (nextState.lastEvent.type === 'CARD_FOUND') {
        soundEffects.playCardFound();
        try {
          confetti({
            particleCount: 75,
            spread: 68,
            origin: { y: 0.62 },
            colors: ['#fafafa', '#d4d4d8', '#71717a', '#e4e4e7'],
          });
        } catch {
          // Ignorer si canvas indisponible
        }
      }
    }

    if (nextState.phase === 'PLAYING' && prevPhaseRef.current === 'SUBMISSION') {
      soundEffects.playRoundStart();
    }

    if (nextState.phase === 'SUBMISSION' && nextState.submission) {
      const targetKey = `${nextState.roundNumber}_${nextState.submission.targetPlayerId}`;
      if (
        prevTargetKeyRef.current === targetKey &&
        nextState.submission.submittedCount > prevSubmittedCountRef.current
      ) {
        soundEffects.playProposalReceived();
      }
      prevTargetKeyRef.current = targetKey;
      prevSubmittedCountRef.current = nextState.submission.submittedCount;
    } else {
      prevTargetKeyRef.current = null;
      prevSubmittedCountRef.current = 0;
    }

    prevPhaseRef.current = nextState.phase;
  }, []);

  const broadcastStateToAll = useCallback(() => {
    const engine = hostEngineRef.current;
    const transport = transportRef.current;
    if (!engine) return;

    if (transport) {
      for (const client of engine.getConnectedClients()) {
        const clientState = engine.buildSanitizedStateForPlayer(client.playerId);
        transport.sendToClient(client.connectionId, {
          type: 'STATE_SYNC',
          state: clientState,
        });
      }
    }

    const hostState = engine.buildSanitizedStateForPlayer(engine.getHostPlayerId());
    applyIncomingState(hostState);
    adminTelemetryRef.current?.publishSnapshot(engine.buildAdminSnapshot());
  }, [applyIncomingState]);

  const scheduleAutoResultsIfAllResolved = useCallback(() => {
    const engine = hostEngineRef.current;
    if (!engine) return;

    if (autoResultsTimerRef.current !== null) {
      window.clearTimeout(autoResultsTimerRef.current);
      autoResultsTimerRef.current = null;
    }

    if (engine.isAllConnectedPlayersResolved()) {
      autoResultsTimerRef.current = window.setTimeout(() => {
        autoResultsTimerRef.current = null;
        if (hostEngineRef.current && hostEngineRef.current.isAllConnectedPlayersResolved()) {
          if (hostEngineRef.current.endRoundToResults()) {
            broadcastStateToAll();
          }
        }
      }, 2800);
    }
  }, [broadcastStateToAll]);

  const cleanupTransportOnly = useCallback(() => {
    clearTimers();
    if (adminTelemetryRef.current) {
      adminTelemetryRef.current.stop();
      adminTelemetryRef.current = null;
    }
    if (transportRef.current) {
      transportRef.current.disconnect();
      transportRef.current = null;
    }
    hostEngineRef.current = null;
    roleRef.current = null;
    pendingProposalResolverRef.current = null;
  }, [clearTimers]);

  useEffect(() => {
    return () => {
      cleanupTransportOnly();
    };
  }, [cleanupTransportOnly]);

  const createRoom = useCallback(
    async (rawPseudo: string, rawRoomCode: string): Promise<boolean> => {
      const cleanPseudo = rawPseudo.trim().replace(/\s+/g, ' ');
      if (cleanPseudo.length < 2 || cleanPseudo.length > 20) {
        setErrorMessage('Le pseudo doit contenir entre 2 et 20 caractères.');
        return false;
      }

      const normalizedCode = normalizeRoomCode(rawRoomCode);
      if (!isValidRoomCode(normalizedCode)) {
        setErrorMessage(
          'La clé de salle doit contenir entre 3 et 20 caractères (lettres, chiffres, tirets).'
        );
        return false;
      }

      cleanupTransportOnly();
      setErrorMessage(null);
      setHostClosedReason(null);
      setRestorableSession(null);
      setIsConnecting(true);
      setConnectionStatusText(`Création de la salle ${normalizedCode} via WebRTC...`);

      const hostPlayerId = generatePlayerId();
      playerIdRef.current = hostPlayerId;
      roleRef.current = 'host';
      saveLastPseudo(cleanPseudo);
      setDefaultPseudo(cleanPseudo);

      const engine = new HostGameEngine(normalizedCode, hostPlayerId, cleanPseudo);
      hostEngineRef.current = engine;
      const transport = createNetworkService();
      transportRef.current = transport;

      try {
        await transport.hostRoom(normalizedCode, {
          onClientConnected: () => {
            // Attendre JOIN_REQUEST pour enregistrer le pseudo
          },
          onClientMessage: (connectionId: string, message: ClientToHostMessage) => {
            const activeEngine = hostEngineRef.current;
            if (!activeEngine) return;

            switch (message.type) {
              case 'JOIN_REQUEST': {
                const res = activeEngine.handleJoinRequest(
                  connectionId,
                  message.playerId,
                  message.pseudo
                );
                if (!res.accepted) {
                  transport.sendToClient(connectionId, {
                    type: 'JOIN_REJECTED',
                    reason: res.reason,
                  });
                  return;
                }

                transport.sendToClient(connectionId, {
                  type: 'JOIN_ACCEPTED',
                  playerId: res.playerId,
                  pseudo: res.pseudo,
                  state: activeEngine.buildSanitizedStateForPlayer(res.playerId),
                });
                broadcastStateToAll();
                break;
              }

              case 'SUBMIT_PROPOSAL': {
                const res = activeEngine.submitProposal(
                  message.playerId,
                  message.targetPlayerId,
                  message.imageDataUrl,
                  message.label
                );
                transport.sendToClient(connectionId, {
                  type: 'PROPOSAL_ACK',
                  targetPlayerId: message.targetPlayerId,
                  accepted: res.accepted,
                  reason: res.reason,
                });
                if (res.accepted) {
                  broadcastStateToAll();
                }
                break;
              }

              case 'TOGGLE_FOUND_VOTE': {
                const changed = activeEngine.toggleFoundVote(
                  message.playerId,
                  message.targetPlayerId
                );
                if (changed) {
                  broadcastStateToAll();
                  scheduleAutoResultsIfAllResolved();
                }
                break;
              }

              case 'SURRENDER_CARD': {
                const changed = activeEngine.surrenderCard(message.playerId);
                if (changed) {
                  broadcastStateToAll();
                  scheduleAutoResultsIfAllResolved();
                }
                break;
              }

              case 'LEAVE_ROOM': {
                const changed = activeEngine.handlePlayerDisconnected(connectionId);
                if (changed) {
                  broadcastStateToAll();
                  scheduleAutoResultsIfAllResolved();
                }
                break;
              }

              case 'PING': {
                transport.sendToClient(connectionId, {
                  type: 'PONG',
                  sentAt: message.sentAt,
                });
                break;
              }
            }
          },
          onClientDisconnected: (connectionId: string) => {
            const activeEngine = hostEngineRef.current;
            if (!activeEngine) return;
            const changed = activeEngine.handlePlayerDisconnected(connectionId);
            if (changed) {
              broadcastStateToAll();
              scheduleAutoResultsIfAllResolved();
            }
          },
          onTransportError: (msg: string) => {
            setErrorMessage(msg);
          },
        });

        const telemetry = new AdminTelemetryPublisher();
        adminTelemetryRef.current = telemetry;
        void telemetry.start(normalizedCode, () =>
          hostEngineRef.current ? hostEngineRef.current.buildAdminSnapshot() : null
        );

        broadcastStateToAll();
        setIsConnecting(false);
        setConnectionStatusText('');
        return true;
      } catch (err) {
        cleanupTransportOnly();
        setIsConnecting(false);
        setConnectionStatusText('');
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Impossible de créer la salle pour le moment.'
        );
        return false;
      }
    },
    [broadcastStateToAll, cleanupTransportOnly, scheduleAutoResultsIfAllResolved]
  );

  const joinRoom = useCallback(
    async (
      rawPseudo: string,
      rawRoomCode: string,
      reconnectPlayerId?: string
    ): Promise<boolean> => {
      const cleanPseudo = rawPseudo.trim().replace(/\s+/g, ' ');
      if (cleanPseudo.length < 2 || cleanPseudo.length > 20) {
        setErrorMessage('Le pseudo doit contenir entre 2 et 20 caractères.');
        return false;
      }

      const normalizedCode = normalizeRoomCode(rawRoomCode);
      if (!isValidRoomCode(normalizedCode)) {
        setErrorMessage('Veuillez saisir une clé de salle valide.');
        return false;
      }

      cleanupTransportOnly();
      setErrorMessage(null);
      setHostClosedReason(null);
      setRestorableSession(null);
      setIsConnecting(true);
      setConnectionStatusText(`Connexion à la salle ${normalizedCode}...`);

      const playerId = reconnectPlayerId || generatePlayerId();
      playerIdRef.current = playerId;
      roleRef.current = 'client';
      saveLastPseudo(cleanPseudo);
      setDefaultPseudo(cleanPseudo);

      const transport = createNetworkService();
      transportRef.current = transport;

      let resolveHandshake: ((ok: boolean) => void) | null = null;
      let handshakeDone = false;

      const finishHandshake = (ok: boolean, rejectMsg?: string) => {
        if (handshakeDone) return;
        handshakeDone = true;
        setIsConnecting(false);
        setConnectionStatusText('');
        if (!ok) {
          if (rejectMsg) setErrorMessage(rejectMsg);
          cleanupTransportOnly();
        }
        resolveHandshake?.(ok);
      };

      const handshakePromise = new Promise<boolean>((resolve) => {
        resolveHandshake = resolve;
      });

      const handshakeTimer = window.setTimeout(() => {
        finishHandshake(
          false,
          "L'hôte n'a pas répondu à la demande de connexion dans le délai imparti."
        );
      }, 20000);

      try {
        await transport.joinRoom(
          normalizedCode,
          {
            onHostMessage: (message: HostToClientMessage) => {
              switch (message.type) {
                case 'JOIN_ACCEPTED': {
                  window.clearTimeout(handshakeTimer);
                  playerIdRef.current = message.playerId;
                  applyIncomingState(message.state);
                  finishHandshake(true);
                  break;
                }

                case 'JOIN_REJECTED': {
                  window.clearTimeout(handshakeTimer);
                  finishHandshake(false, message.reason);
                  break;
                }

                case 'STATE_SYNC': {
                  applyIncomingState(message.state);
                  break;
                }

                case 'PROPOSAL_ACK': {
                  if (pendingProposalResolverRef.current) {
                    const resolver = pendingProposalResolverRef.current;
                    pendingProposalResolverRef.current = null;
                    resolver({
                      ok: message.accepted,
                      error: message.reason,
                    });
                  }
                  break;
                }

                case 'ROOM_CLOSED': {
                  window.clearTimeout(handshakeTimer);
                  clearStoredSession();
                  cleanupTransportOnly();
                  setGameState(null);
                  setHostClosedReason(message.reason);
                  break;
                }

                case 'PONG': {
                  break;
                }
              }
            },
            onHostDisconnected: (reason: string) => {
              window.clearTimeout(handshakeTimer);
              if (!handshakeDone) {
                finishHandshake(false, reason);
                return;
              }
              clearStoredSession();
              cleanupTransportOnly();
              setGameState(null);
              setHostClosedReason(reason);
            },
            onTransportError: (msg: string) => {
              setErrorMessage(msg);
            },
          },
          15000
        );

        transport.sendToHost({
          type: 'JOIN_REQUEST',
          playerId,
          pseudo: cleanPseudo,
        });

        return await handshakePromise;
      } catch (err) {
        window.clearTimeout(handshakeTimer);
        finishHandshake(
          false,
          err instanceof Error
            ? err.message
            : `Impossible de rejoindre la salle « ${normalizedCode} ».`
        );
        return false;
      }
    },
    [applyIncomingState, cleanupTransportOnly]
  );

  const startGame = useCallback(() => {
    const engine = hostEngineRef.current;
    if (!engine) return;
    const res = engine.startGameFromLobby();
    if (!res.ok && res.reason) {
      setErrorMessage(res.reason);
      return;
    }
    setErrorMessage(null);
    soundEffects.playRoundStart();
    broadcastStateToAll();
  }, [broadcastStateToAll]);

  const startNewRound = useCallback(() => {
    const engine = hostEngineRef.current;
    if (!engine) return;
    if (autoResultsTimerRef.current !== null) {
      window.clearTimeout(autoResultsTimerRef.current);
      autoResultsTimerRef.current = null;
    }
    const res = engine.startNewRound();
    if (!res.ok && res.reason) {
      setErrorMessage(res.reason);
    }
    soundEffects.playRoundStart();
    broadcastStateToAll();
  }, [broadcastStateToAll]);

  const endRoundToResults = useCallback(() => {
    const engine = hostEngineRef.current;
    if (!engine) return;
    if (autoResultsTimerRef.current !== null) {
      window.clearTimeout(autoResultsTimerRef.current);
      autoResultsTimerRef.current = null;
    }
    if (engine.endRoundToResults()) {
      broadcastStateToAll();
    }
  }, [broadcastStateToAll]);

  const submitProposal = useCallback(
    async (
      targetPlayerId: string,
      imageDataUrl: string,
      label?: string
    ): Promise<ProposalSubmitResult> => {
      if (roleRef.current === 'host' && hostEngineRef.current) {
        const res = hostEngineRef.current.submitProposal(
          hostEngineRef.current.getHostPlayerId(),
          targetPlayerId,
          imageDataUrl,
          label
        );
        if (res.accepted) {
          broadcastStateToAll();
          return { ok: true };
        }
        return { ok: false, error: res.reason || 'Erreur lors de la soumission.' };
      }

      const transport = transportRef.current;
      if (!transport || !transport.isConnected()) {
        return {
          ok: false,
          error: "La connexion avec l'hôte a été perdue.",
        };
      }

      return new Promise<ProposalSubmitResult>((resolve) => {
        const timeout = window.setTimeout(() => {
          if (pendingProposalResolverRef.current) {
            pendingProposalResolverRef.current = null;
            resolve({
              ok: false,
              error: "Délai d'envoi dépassé. Réessayez.",
            });
          }
        }, 8000);

        pendingProposalResolverRef.current = (res) => {
          window.clearTimeout(timeout);
          resolve(res);
        };

        transport.sendToHost({
          type: 'SUBMIT_PROPOSAL',
          playerId: playerIdRef.current,
          targetPlayerId,
          imageDataUrl,
          label,
        });
      });
    },
    [broadcastStateToAll]
  );

  const toggleFoundVote = useCallback(
    (targetPlayerId: string) => {
      const target = gameState?.players.find((p) => p.id === targetPlayerId);
      const alreadyVoted = target?.foundVotes.includes(playerIdRef.current) ?? false;
      soundEffects.playVoteTick(!alreadyVoted);

      if (roleRef.current === 'host' && hostEngineRef.current) {
        if (
          hostEngineRef.current.toggleFoundVote(
            hostEngineRef.current.getHostPlayerId(),
            targetPlayerId
          )
        ) {
          broadcastStateToAll();
          scheduleAutoResultsIfAllResolved();
        }
        return;
      }

      transportRef.current?.sendToHost({
        type: 'TOGGLE_FOUND_VOTE',
        playerId: playerIdRef.current,
        targetPlayerId,
      });
    },
    [broadcastStateToAll, gameState, scheduleAutoResultsIfAllResolved]
  );

  const surrenderCard = useCallback(() => {
    if (roleRef.current === 'host' && hostEngineRef.current) {
      if (hostEngineRef.current.surrenderCard(hostEngineRef.current.getHostPlayerId())) {
        broadcastStateToAll();
        scheduleAutoResultsIfAllResolved();
      }
      return;
    }

    transportRef.current?.sendToHost({
      type: 'SURRENDER_CARD',
      playerId: playerIdRef.current,
    });
  }, [broadcastStateToAll, scheduleAutoResultsIfAllResolved]);

  const leaveRoom = useCallback(() => {
    if (roleRef.current === 'host' && hostEngineRef.current && transportRef.current) {
      for (const client of hostEngineRef.current.getConnectedClients()) {
        transportRef.current.sendToClient(client.connectionId, {
          type: 'ROOM_CLOSED',
          reason: "L'hôte a fermé la salle de jeu.",
        });
      }
    } else if (roleRef.current === 'client' && transportRef.current) {
      transportRef.current.sendToHost({
        type: 'LEAVE_ROOM',
        playerId: playerIdRef.current,
      });
    }

    // Laisser un micro-délai pour que le message LEAVE_ROOM/ROOM_CLOSED parte sur le DataChannel
    const transportToClose = transportRef.current;
    transportRef.current = null;
    hostEngineRef.current = null;
    roleRef.current = null;
    if (adminTelemetryRef.current) {
      adminTelemetryRef.current.stop();
      adminTelemetryRef.current = null;
    }
    clearTimers();
    clearStoredSession();
    setGameState(null);
    setToastEvent(null);
    setErrorMessage(null);

    if (transportToClose) {
      window.setTimeout(() => {
        transportToClose.disconnect();
      }, 120);
    }
  }, [clearTimers]);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    soundEffects.setMuted(nextMuted);
    setIsMuted(nextMuted);
  }, [isMuted]);

  const dismissRestorableSession = useCallback(() => {
    clearStoredSession();
    setRestorableSession(null);
  }, []);

  const clearError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  const acknowledgeHostClosed = useCallback(() => {
    setHostClosedReason(null);
  }, []);

  return {
    gameState,
    isConnecting,
    connectionStatusText,
    errorMessage,
    toastEvent,
    hostClosedReason,
    isMuted,
    restorableSession,
    defaultPseudo,
    createRoom,
    joinRoom,
    startGame,
    startNewRound,
    endRoundToResults,
    submitProposal,
    toggleFoundVote,
    surrenderCard,
    leaveRoom,
    toggleMute,
    dismissRestorableSession,
    clearError,
    acknowledgeHostClosed,
  };
}
