import { useCallback, useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { AdminTelemetryPublisher } from '../services/adminTelemetry';
import { HostGameEngine } from '../services/hostGameEngine';
import { createNetworkService } from '../services/networkService';
import type { INetworkTransport } from '../services/networkTypes';
import type {
  AnnouncementEvent,
  BlackjackActionKind,
  BlackjackState,
  ChatAttachment,
  ChatMessage,
  ClientToHostMessage,
  FloatingReaction,
  GameMode,
  GamePhase,
  HostToClientMessage,
  MiniGameId,
  MiniGameLeaderboards,
  MiniGameScoreEntry,
  PollState,
  RouletteState,
  SanitizedGameState,
} from '../types/game';
import { trackEvent } from '../utils/analytics';
import { createBackgroundInterval } from '../utils/backgroundTimer';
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

const REACTIONS_MUTE_KEY = 'devinetete_reactions_muted';

function loadReactionsMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(REACTIONS_MUTE_KEY) === 'true';
  } catch {
    return false;
  }
}

function createEmptyLeaderboards(): MiniGameLeaderboards {
  return {
    flappy: [],
    aim: [],
    dodge: [],
    tetris: [],
    roulette: [],
  };
}

export function useGameManager() {
  const [gameState, setGameState] = useState<SanitizedGameState | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [miniGameLeaderboards, setMiniGameLeaderboards] = useState<MiniGameLeaderboards>(
    createEmptyLeaderboards
  );
  const [rouletteState, setRouletteState] = useState<RouletteState | null>(null);
  const [pollState, setPollState] = useState<PollState | null>(null);
  const [blackjackState, setBlackjackState] = useState<BlackjackState | null>(null);
  const [isReactionsMuted, setIsReactionsMuted] = useState<boolean>(() => loadReactionsMuted());
  const [isConnecting, setIsConnecting] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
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

  const activeClientCredsRef = useRef<{
    pseudo: string;
    roomCode: string;
    playerId: string;
  } | null>(null);
  const isReconnectingRef = useRef<boolean>(false);
  const autoReconnectAbortRef = useRef<boolean>(false);
  const wakeRetryWaitRef = useRef<(() => void) | null>(null);

  const autoResultsTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const reactionTimersRef = useRef<number[]>([]);
  const reactionsMutedRef = useRef<boolean>(isReactionsMuted);
  reactionsMutedRef.current = isReactionsMuted;
  const votingTickerStopRef = useRef<(() => void) | null>(null);
  const votingEarlyFinalizeTimerRef = useRef<number | null>(null);
  const syncHostVotingTimersRef = useRef<() => void>(() => {});
  const rouletteTickerStopRef = useRef<(() => void) | null>(null);

  const prevEventIdRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<GamePhase | null>(null);
  const prevTargetKeyRef = useRef<string | null>(null);
  const prevSubmittedCountRef = useRef<number>(0);

  const pendingProposalResolverRef = useRef<((res: ProposalSubmitResult) => void) | null>(null);

  const stopVotingTimers = useCallback(() => {
    if (votingTickerStopRef.current) {
      votingTickerStopRef.current();
      votingTickerStopRef.current = null;
    }
    if (votingEarlyFinalizeTimerRef.current !== null) {
      window.clearTimeout(votingEarlyFinalizeTimerRef.current);
      votingEarlyFinalizeTimerRef.current = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    stopVotingTimers();
    if (rouletteTickerStopRef.current) {
      rouletteTickerStopRef.current();
      rouletteTickerStopRef.current = null;
    }
    if (autoResultsTimerRef.current !== null) {
      window.clearTimeout(autoResultsTimerRef.current);
      autoResultsTimerRef.current = null;
    }
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (reactionTimersRef.current.length > 0) {
      for (const id of reactionTimersRef.current) {
        window.clearTimeout(id);
      }
      reactionTimersRef.current = [];
    }
  }, [stopVotingTimers]);

  const appendChatMessage = useCallback((msg: ChatMessage) => {
    setChatMessages((prev) =>
      prev.some((existing) => existing.id === msg.id) ? prev : [...prev.slice(-79), msg]
    );
  }, []);

  const appendReaction = useCallback((reaction: FloatingReaction) => {
    if (reactionsMutedRef.current) return;
    soundEffects.playReactionPop(reaction.emoji);
    setFloatingReactions((prev) =>
      prev.some((existing) => existing.id === reaction.id)
        ? prev
        : [...prev.slice(-9), reaction]
    );

    const timerId = window.setTimeout(() => {
      reactionTimersRef.current = reactionTimersRef.current.filter((id) => id !== timerId);
      setFloatingReactions((prev) => prev.filter((item) => item.id !== reaction.id));
    }, 4200);
    reactionTimersRef.current.push(timerId);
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
          gameMode: nextState.gameMode,
          phase: nextState.phase,
          updatedAt: Date.now(),
        });
      }
    }

    // Sons, confettis et événements Analytics sur les transitions d'états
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
        trackEvent('card_found', { rank: nextState.lastEvent.rank ?? 0 });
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

    if (nextState.phase === 'RESULTS' && prevPhaseRef.current === 'PLAYING') {
      trackEvent('round_completed', {
        round: nextState.roundNumber,
        players: nextState.players.length,
      });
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
    syncHostVotingTimersRef.current();
  }, [applyIncomingState]);

  const broadcastChatMessage = useCallback(
    (chatMsg: ChatMessage) => {
      appendChatMessage(chatMsg);
      const engine = hostEngineRef.current;
      const transport = transportRef.current;
      if (!engine || !transport) return;

      for (const client of engine.getConnectedClients()) {
        transport.sendToClient(client.connectionId, {
          type: 'CHAT_BROADCAST',
          message: chatMsg,
        });
      }
    },
    [appendChatMessage]
  );

  const broadcastReaction = useCallback(
    (reaction: FloatingReaction) => {
      appendReaction(reaction);
      const engine = hostEngineRef.current;
      const transport = transportRef.current;
      if (!engine || !transport) return;

      for (const client of engine.getConnectedClients()) {
        transport.sendToClient(client.connectionId, {
          type: 'REACTION_BROADCAST',
          reaction,
        });
      }
    },
    [appendReaction]
  );

  const broadcastRouletteState = useCallback((nextRoulette: RouletteState) => {
    setRouletteState(nextRoulette);
    const engine = hostEngineRef.current;
    const transport = transportRef.current;
    if (!engine || !transport) return;

    for (const client of engine.getConnectedClients()) {
      transport.sendToClient(client.connectionId, {
        type: 'ROULETTE_STATE_SYNC',
        rouletteState: nextRoulette,
      });
    }
  }, []);

  const broadcastPollState = useCallback((nextPoll: PollState) => {
    setPollState(nextPoll);
    const engine = hostEngineRef.current;
    const transport = transportRef.current;
    if (!engine || !transport) return;

    for (const client of engine.getConnectedClients()) {
      transport.sendToClient(client.connectionId, {
        type: 'POLL_STATE_SYNC',
        pollState: nextPoll,
      });
    }
  }, []);

  const broadcastBlackjackState = useCallback((nextBj: BlackjackState) => {
    setBlackjackState(nextBj);
    const engine = hostEngineRef.current;
    const transport = transportRef.current;
    if (!engine || !transport) return;

    for (const client of engine.getConnectedClients()) {
      transport.sendToClient(client.connectionId, {
        type: 'BJ_STATE_SYNC',
        blackjackState: nextBj,
      });
    }
  }, []);

  const broadcastMiniGameLeaderboard = useCallback(
    (gameId: MiniGameId, leaderboard: MiniGameScoreEntry[]) => {
      setMiniGameLeaderboards((prev) => ({
        ...prev,
        [gameId]: leaderboard,
      }));
      const engine = hostEngineRef.current;
      const transport = transportRef.current;
      if (!engine || !transport) return;

      for (const client of engine.getConnectedClients()) {
        transport.sendToClient(client.connectionId, {
          type: 'MINIGAME_LEADERBOARD_SYNC',
          gameId,
          leaderboard,
        });
      }
    },
    []
  );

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

  syncHostVotingTimersRef.current = () => {
    const engine = hostEngineRef.current;
    const votingEndsAt = engine?.getVotingEndsAt() ?? null;

    if (!engine || votingEndsAt === null) {
      stopVotingTimers();
      return;
    }

    if (!votingTickerStopRef.current) {
      votingTickerStopRef.current = createBackgroundInterval(() => {
        const activeEngine = hostEngineRef.current;
        if (!activeEngine || activeEngine.getVotingEndsAt() === null) {
          stopVotingTimers();
          return;
        }
        if (activeEngine.finalizeProposalVote(false)) {
          stopVotingTimers();
          broadcastStateToAll();
        }
      }, 250);
    }

    if (engine.hasAllVotersVoted()) {
      if (votingEarlyFinalizeTimerRef.current === null) {
        votingEarlyFinalizeTimerRef.current = window.setTimeout(() => {
          votingEarlyFinalizeTimerRef.current = null;
          const activeEngine = hostEngineRef.current;
          if (activeEngine && activeEngine.finalizeProposalVote(true)) {
            stopVotingTimers();
            broadcastStateToAll();
          }
        }, 1200);
      }
    } else if (votingEarlyFinalizeTimerRef.current !== null) {
      window.clearTimeout(votingEarlyFinalizeTimerRef.current);
      votingEarlyFinalizeTimerRef.current = null;
    }
  };

  const cleanupTransportOnly = useCallback(() => {
    clearTimers();
    autoReconnectAbortRef.current = true;
    isReconnectingRef.current = false;
    wakeRetryWaitRef.current?.();
    wakeRetryWaitRef.current = null;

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
    const onWake = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        wakeRetryWaitRef.current?.();
      }
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('online', onWake);
    return () => {
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('online', onWake);
      cleanupTransportOnly();
    };
  }, [cleanupTransportOnly]);

  const createRoom = useCallback(
    async (
      rawPseudo: string,
      rawRoomCode: string,
      gameMode: GameMode = 'qui-est-ce'
    ): Promise<boolean> => {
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
      activeClientCredsRef.current = null;
      setChatMessages([]);
      setFloatingReactions([]);
      setMiniGameLeaderboards(createEmptyLeaderboards());
      setRouletteState(null);
      setPollState(null);
      setBlackjackState(null);
      setIsReconnecting(false);
      setErrorMessage(null);
      setHostClosedReason(null);
      setRestorableSession(null);
      setIsConnecting(true);
      setConnectionStatusText(`Création de la salle ${normalizedCode}...`);

      const hostPlayerId = generatePlayerId();
      playerIdRef.current = hostPlayerId;
      roleRef.current = 'host';
      saveLastPseudo(cleanPseudo);
      setDefaultPseudo(cleanPseudo);

      const engine = new HostGameEngine(normalizedCode, hostPlayerId, cleanPseudo, gameMode);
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
                  chatHistory: activeEngine.getChatHistory(),
                  miniGameLeaderboards: activeEngine.getAllMiniGameLeaderboards(),
                  rouletteState: activeEngine.getRouletteState(),
                  pollState: activeEngine.getPollState(),
                  blackjackState: activeEngine.getBlackjackState(),
                });
                broadcastStateToAll();
                broadcastBlackjackState(activeEngine.getBlackjackState());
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

              case 'VOTE_PROPOSAL': {
                const res = activeEngine.voteProposal(
                  message.playerId,
                  message.targetPlayerId,
                  message.candidateId
                );
                if (res.changed) {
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

              case 'CHAT_MESSAGE': {
                const chatMsg = activeEngine.addChatMessage(
                  message.playerId,
                  message.text,
                  message.attachment
                );
                if (chatMsg) {
                  broadcastChatMessage(chatMsg);
                }
                break;
              }

              case 'SEND_REACTION': {
                const reaction = activeEngine.createReaction(
                  message.playerId,
                  message.emoji,
                  message.label
                );
                if (reaction) {
                  broadcastReaction(reaction);
                }
                break;
              }

              case 'UPDATE_MINIGAME_SCORE': {
                const updatedBoard = activeEngine.recordMiniGameScore(
                  message.playerId,
                  message.gameId,
                  message.score
                );
                if (updatedBoard) {
                  broadcastMiniGameLeaderboard(message.gameId, updatedBoard);
                }
                break;
              }

              case 'ROULETTE_PLACE_BET': {
                if (
                  activeEngine.placeRouletteBet(
                    message.playerId,
                    message.betKey,
                    message.amount
                  )
                ) {
                  broadcastRouletteState(activeEngine.getRouletteState());
                }
                break;
              }

              case 'ROULETTE_CLEAR_BETS': {
                if (activeEngine.clearPlayerRouletteBets(message.playerId) > 0) {
                  broadcastRouletteState(activeEngine.getRouletteState());
                }
                break;
              }

              case 'CREATE_POLL': {
                const res = activeEngine.createPoll(
                  message.playerId,
                  message.question,
                  message.options,
                  message.durationSec,
                  message.imageDataUrl,
                  message.queueIfBusy
                );
                if (res.ok) {
                  broadcastPollState(activeEngine.getPollState());
                }
                break;
              }

              case 'VOTE_POLL': {
                if (activeEngine.votePoll(message.playerId, message.pollId, message.optionId)) {
                  broadcastPollState(activeEngine.getPollState());
                }
                break;
              }

              case 'BJ_PLACE_BET': {
                if (activeEngine.placeBlackjackBet(message.playerId, message.amount)) {
                  broadcastBlackjackState(activeEngine.getBlackjackState());
                }
                break;
              }

              case 'BJ_CLEAR_BET': {
                if (activeEngine.clearBlackjackBet(message.playerId) > 0) {
                  broadcastBlackjackState(activeEngine.getBlackjackState());
                }
                break;
              }

              case 'BJ_START_NOW': {
                if (activeEngine.startBlackjackNow(message.playerId)) {
                  broadcastBlackjackState(activeEngine.getBlackjackState());
                }
                break;
              }

              case 'BJ_ACTION': {
                if (activeEngine.blackjackAction(message.playerId, message.action)) {
                  broadcastBlackjackState(activeEngine.getBlackjackState());
                }
                break;
              }

              case 'UC_NEXT_SPEAKER': {
                if (activeEngine.advanceUndercoverSpeaker(message.playerId, message.clue)) {
                  broadcastStateToAll();
                }
                break;
              }

              case 'UC_SKIP_DISCUSSION': {
                if (activeEngine.skipUndercoverDiscussion(message.playerId)) {
                  broadcastStateToAll();
                }
                break;
              }

              case 'UC_CAST_VOTE': {
                if (activeEngine.castUndercoverVote(message.playerId, message.targetPlayerId)) {
                  broadcastStateToAll();
                }
                break;
              }

              case 'UC_CLOSE_VOTING': {
                if (activeEngine.closeUndercoverVoting(message.playerId)) {
                  broadcastStateToAll();
                }
                break;
              }

              case 'LEAVE_ROOM': {
                const changed = activeEngine.handlePlayerDisconnected(connectionId);
                if (changed) {
                  broadcastStateToAll();
                  broadcastBlackjackState(activeEngine.getBlackjackState());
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
              broadcastBlackjackState(activeEngine.getBlackjackState());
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
        broadcastRouletteState(engine.getRouletteState());
        broadcastPollState(engine.getPollState());
        broadcastBlackjackState(engine.getBlackjackState());
        rouletteTickerStopRef.current = createBackgroundInterval(() => {
          const activeEngine = hostEngineRef.current;
          if (!activeEngine) return;
          if (activeEngine.tickRoulette()) {
            broadcastRouletteState(activeEngine.getRouletteState());
          }
          if (activeEngine.tickPolls()) {
            broadcastPollState(activeEngine.getPollState());
          }
          if (activeEngine.tickBlackjack()) {
            broadcastBlackjackState(activeEngine.getBlackjackState());
          }
          if (activeEngine.tickUndercover()) {
            broadcastStateToAll();
          }
        }, 250);
        trackEvent('room_created', { room_code: normalizedCode });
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
    [
      broadcastBlackjackState,
      broadcastChatMessage,
      broadcastMiniGameLeaderboard,
      broadcastPollState,
      broadcastReaction,
      broadcastRouletteState,
      broadcastStateToAll,
      cleanupTransportOnly,
      scheduleAutoResultsIfAllResolved,
    ]
  );

  const attemptClientConnectOnce = useCallback(
    async (
      cleanPseudo: string,
      normalizedCode: string,
      playerId: string,
      onUnexpectedDrop: (reason: string) => void
    ): Promise<{ ok: boolean; rejected?: boolean; error?: string }> => {
      if (transportRef.current) {
        transportRef.current.disconnect();
        transportRef.current = null;
      }

      const transport = createNetworkService();
      transportRef.current = transport;
      roleRef.current = 'client';
      playerIdRef.current = playerId;

      let resolveHandshake: ((res: { ok: boolean; rejected?: boolean; error?: string }) => void) | null =
        null;
      let handshakeDone = false;

      const finishHandshake = (res: { ok: boolean; rejected?: boolean; error?: string }) => {
        if (handshakeDone) return;
        handshakeDone = true;
        if (!res.ok) {
          if (transportRef.current === transport) {
            transport.disconnect();
            transportRef.current = null;
          }
        }
        resolveHandshake?.(res);
      };

      const handshakePromise = new Promise<{
        ok: boolean;
        rejected?: boolean;
        error?: string;
      }>((resolve) => {
        resolveHandshake = resolve;
      });

      const handshakeTimer = window.setTimeout(() => {
        finishHandshake({
          ok: false,
          error: "L'hôte n'a pas répondu à la demande de connexion dans le délai imparti.",
        });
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
                  activeClientCredsRef.current = {
                    pseudo: cleanPseudo,
                    roomCode: normalizedCode,
                    playerId: message.playerId,
                  };
                  if (Array.isArray(message.chatHistory)) {
                    setChatMessages((prev) => {
                      const merged = [...prev];
                      for (const m of message.chatHistory!) {
                        if (!merged.some((e) => e.id === m.id)) {
                          merged.push(m);
                        }
                      }
                      return merged.slice(-80);
                    });
                  }
                  if (message.miniGameLeaderboards) {
                    setMiniGameLeaderboards({
                      flappy: message.miniGameLeaderboards.flappy ?? [],
                      aim: message.miniGameLeaderboards.aim ?? [],
                      dodge: message.miniGameLeaderboards.dodge ?? [],
                      tetris: message.miniGameLeaderboards.tetris ?? [],
                      roulette: message.miniGameLeaderboards.roulette ?? [],
                    });
                  }
                  if (message.rouletteState) {
                    setRouletteState(message.rouletteState);
                  }
                  if (message.pollState) {
                    setPollState(message.pollState);
                  }
                  if (message.blackjackState) {
                    setBlackjackState(message.blackjackState);
                  }
                  applyIncomingState(message.state);
                  finishHandshake({ ok: true });
                  break;
                }

                case 'JOIN_REJECTED': {
                  window.clearTimeout(handshakeTimer);
                  finishHandshake({ ok: false, rejected: true, error: message.reason });
                  break;
                }

                case 'STATE_SYNC': {
                  applyIncomingState(message.state);
                  break;
                }

                case 'CHAT_BROADCAST': {
                  appendChatMessage(message.message);
                  break;
                }

                case 'REACTION_BROADCAST': {
                  appendReaction(message.reaction);
                  break;
                }

                case 'MINIGAME_LEADERBOARD_SYNC': {
                  setMiniGameLeaderboards((prev) => ({
                    ...prev,
                    [message.gameId]: message.leaderboard,
                  }));
                  break;
                }

                case 'ROULETTE_STATE_SYNC': {
                  setRouletteState(message.rouletteState);
                  break;
                }

                case 'POLL_STATE_SYNC': {
                  setPollState(message.pollState);
                  break;
                }

                case 'BJ_STATE_SYNC': {
                  setBlackjackState(message.blackjackState);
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
                  activeClientCredsRef.current = null;
                  autoReconnectAbortRef.current = true;
                  isReconnectingRef.current = false;
                  setIsReconnecting(false);
                  clearStoredSession();
                  cleanupTransportOnly();
                  setGameState(null);
                  setChatMessages([]);
                  setFloatingReactions([]);
                  setMiniGameLeaderboards(createEmptyLeaderboards());
                  setRouletteState(null);
                  setPollState(null);
                  setBlackjackState(null);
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
                finishHandshake({ ok: false, error: reason });
                return;
              }
              if (transportRef.current === transport) {
                onUnexpectedDrop(reason);
              }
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
        const msg =
          err instanceof Error
            ? err.message
            : `Impossible de rejoindre la salle « ${normalizedCode} ».`;
        finishHandshake({ ok: false, error: msg });
        return { ok: false, error: msg };
      }
    },
    [appendChatMessage, appendReaction, applyIncomingState, cleanupTransportOnly]
  );

  const runClientAutoReconnect = useCallback(
    async (fallbackReason: string) => {
      const creds = activeClientCredsRef.current;
      if (!creds || isReconnectingRef.current) return;

      isReconnectingRef.current = true;
      autoReconnectAbortRef.current = false;
      setIsReconnecting(true);

      const delays = [1000, 2500, 4500, 7500];

      for (let i = 0; i < delays.length; i++) {
        if (autoReconnectAbortRef.current || !activeClientCredsRef.current) {
          isReconnectingRef.current = false;
          setIsReconnecting(false);
          return;
        }

        const res = await attemptClientConnectOnce(
          creds.pseudo,
          creds.roomCode,
          creds.playerId,
          (dropReason) => {
            void runClientAutoReconnect(dropReason);
          }
        );

        if (res.ok) {
          isReconnectingRef.current = false;
          setIsReconnecting(false);
          return;
        }

        if (res.rejected) {
          activeClientCredsRef.current = null;
          isReconnectingRef.current = false;
          setIsReconnecting(false);
          clearStoredSession();
          cleanupTransportOnly();
          setGameState(null);
          setChatMessages([]);
          setFloatingReactions([]);
          setMiniGameLeaderboards(createEmptyLeaderboards());
          setRouletteState(null);
          setPollState(null);
          setBlackjackState(null);
          setHostClosedReason(res.error ?? fallbackReason);
          return;
        }

        if (i < delays.length - 1 && !autoReconnectAbortRef.current) {
          await new Promise<void>((resolve) => {
            const timer = window.setTimeout(() => {
              wakeRetryWaitRef.current = null;
              resolve();
            }, delays[i]);
            wakeRetryWaitRef.current = () => {
              window.clearTimeout(timer);
              wakeRetryWaitRef.current = null;
              resolve();
            };
          });
        }
      }

      isReconnectingRef.current = false;
      setIsReconnecting(false);
      if (!autoReconnectAbortRef.current) {
        activeClientCredsRef.current = null;
        clearStoredSession();
        cleanupTransportOnly();
        setGameState(null);
        setChatMessages([]);
        setFloatingReactions([]);
        setMiniGameLeaderboards(createEmptyLeaderboards());
        setRouletteState(null);
        setPollState(null);
        setBlackjackState(null);
        setHostClosedReason(fallbackReason);
      }
    },
    [attemptClientConnectOnce, cleanupTransportOnly]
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
      activeClientCredsRef.current = null;
      autoReconnectAbortRef.current = false;
      setChatMessages([]);
      setFloatingReactions([]);
      setMiniGameLeaderboards(createEmptyLeaderboards());
      setRouletteState(null);
      setPollState(null);
      setBlackjackState(null);
      setIsReconnecting(false);
      setErrorMessage(null);
      setHostClosedReason(null);
      setRestorableSession(null);
      setIsConnecting(true);
      setConnectionStatusText(`Connexion à la salle ${normalizedCode}...`);

      const playerId = reconnectPlayerId || generatePlayerId();
      saveLastPseudo(cleanPseudo);
      setDefaultPseudo(cleanPseudo);

      const res = await attemptClientConnectOnce(
        cleanPseudo,
        normalizedCode,
        playerId,
        (reason) => {
          void runClientAutoReconnect(reason);
        }
      );

      setIsConnecting(false);
      setConnectionStatusText('');

      if (!res.ok) {
        activeClientCredsRef.current = null;
        cleanupTransportOnly();
        setErrorMessage(
          res.error ?? `Impossible de rejoindre la salle « ${normalizedCode} ».`
        );
        return false;
      }

      trackEvent('room_joined', { room_code: normalizedCode });
      return true;
    },
    [attemptClientConnectOnce, cleanupTransportOnly, runClientAutoReconnect]
  );

  const setLobbyGameMode = useCallback(
    (mode: GameMode) => {
      if (roleRef.current !== 'host' || !hostEngineRef.current) return;
      if (hostEngineRef.current.setGameMode(mode)) {
        broadcastStateToAll();
      }
    },
    [broadcastStateToAll]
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
    trackEvent('game_started', { room_code: engine.getRoomCode() });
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

  const voteProposal = useCallback(
    (targetPlayerId: string, candidateId: string) => {
      soundEffects.playVoteTick(true);
      if (roleRef.current === 'host' && hostEngineRef.current) {
        const res = hostEngineRef.current.voteProposal(
          hostEngineRef.current.getHostPlayerId(),
          targetPlayerId,
          candidateId
        );
        if (res.changed) {
          broadcastStateToAll();
        }
        return;
      }

      transportRef.current?.sendToHost({
        type: 'VOTE_PROPOSAL',
        playerId: playerIdRef.current,
        targetPlayerId,
        candidateId,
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

  const undercoverNextSpeaker = useCallback(
    (clue?: string) => {
      if (roleRef.current === 'host' && hostEngineRef.current) {
        if (
          hostEngineRef.current.advanceUndercoverSpeaker(
            hostEngineRef.current.getHostPlayerId(),
            clue
          )
        ) {
          broadcastStateToAll();
        }
        return;
      }

      transportRef.current?.sendToHost({
        type: 'UC_NEXT_SPEAKER',
        playerId: playerIdRef.current,
        ...(clue ? { clue } : {}),
      });
    },
    [broadcastStateToAll]
  );

  const undercoverSkipDiscussion = useCallback(() => {
    if (roleRef.current === 'host' && hostEngineRef.current) {
      if (
        hostEngineRef.current.skipUndercoverDiscussion(
          hostEngineRef.current.getHostPlayerId()
        )
      ) {
        broadcastStateToAll();
      }
      return;
    }

    transportRef.current?.sendToHost({
      type: 'UC_SKIP_DISCUSSION',
      playerId: playerIdRef.current,
    });
  }, [broadcastStateToAll]);

  const undercoverCastVote = useCallback(
    (targetPlayerId: string) => {
      soundEffects.playVoteTick(true);
      if (roleRef.current === 'host' && hostEngineRef.current) {
        if (
          hostEngineRef.current.castUndercoverVote(
            hostEngineRef.current.getHostPlayerId(),
            targetPlayerId
          )
        ) {
          broadcastStateToAll();
        }
        return;
      }

      transportRef.current?.sendToHost({
        type: 'UC_CAST_VOTE',
        playerId: playerIdRef.current,
        targetPlayerId,
      });
    },
    [broadcastStateToAll]
  );

  const undercoverCloseVoting = useCallback(() => {
    if (roleRef.current === 'host' && hostEngineRef.current) {
      if (
        hostEngineRef.current.closeUndercoverVoting(
          hostEngineRef.current.getHostPlayerId()
        )
      ) {
        broadcastStateToAll();
      }
      return;
    }

    transportRef.current?.sendToHost({
      type: 'UC_CLOSE_VOTING',
      playerId: playerIdRef.current,
    });
  }, [broadcastStateToAll]);

  const sendChatMessage = useCallback(
    (text: string, attachment?: ChatAttachment) => {
      const clean = text.trim();
      if (!clean && !attachment) return;

      if (roleRef.current === 'host' && hostEngineRef.current) {
        const msg = hostEngineRef.current.addChatMessage(
          hostEngineRef.current.getHostPlayerId(),
          clean,
          attachment
        );
        if (msg) {
          broadcastChatMessage(msg);
        }
        return;
      }

      transportRef.current?.sendToHost({
        type: 'CHAT_MESSAGE',
        playerId: playerIdRef.current,
        text: clean,
        ...(attachment ? { attachment } : {}),
      });
    },
    [broadcastChatMessage]
  );

  const sendReaction = useCallback(
    (emoji: string, label?: string) => {
      if (roleRef.current === 'host' && hostEngineRef.current) {
        const reaction = hostEngineRef.current.createReaction(
          hostEngineRef.current.getHostPlayerId(),
          emoji,
          label
        );
        if (reaction) {
          broadcastReaction(reaction);
        }
        return;
      }

      transportRef.current?.sendToHost({
        type: 'SEND_REACTION',
        playerId: playerIdRef.current,
        emoji,
        label,
      });
    },
    [broadcastReaction]
  );

  const reportMiniGameScore = useCallback(
    (gameId: MiniGameId, score: number) => {
      if (!Number.isFinite(score) || score <= 0) return;
      if (roleRef.current === 'host' && hostEngineRef.current) {
        const updated = hostEngineRef.current.recordMiniGameScore(
          hostEngineRef.current.getHostPlayerId(),
          gameId,
          score
        );
        if (updated) {
          broadcastMiniGameLeaderboard(gameId, updated);
        }
        return;
      }

      transportRef.current?.sendToHost({
        type: 'UPDATE_MINIGAME_SCORE',
        playerId: playerIdRef.current,
        gameId,
        score: Math.floor(score),
      });
    },
    [broadcastMiniGameLeaderboard]
  );

  const placeRouletteBet = useCallback(
    (betKey: string, amount: number): boolean => {
      if (roleRef.current === 'host' && hostEngineRef.current) {
        const ok = hostEngineRef.current.placeRouletteBet(
          hostEngineRef.current.getHostPlayerId(),
          betKey,
          amount
        );
        if (ok) {
          broadcastRouletteState(hostEngineRef.current.getRouletteState());
        }
        return ok;
      }

      if (!transportRef.current?.isConnected()) return false;
      transportRef.current.sendToHost({
        type: 'ROULETTE_PLACE_BET',
        playerId: playerIdRef.current,
        betKey,
        amount,
      });
      return true;
    },
    [broadcastRouletteState]
  );

  const clearRouletteBets = useCallback(() => {
    if (roleRef.current === 'host' && hostEngineRef.current) {
      if (
        hostEngineRef.current.clearPlayerRouletteBets(
          hostEngineRef.current.getHostPlayerId()
        ) > 0
      ) {
        broadcastRouletteState(hostEngineRef.current.getRouletteState());
      }
      return;
    }

    transportRef.current?.sendToHost({
      type: 'ROULETTE_CLEAR_BETS',
      playerId: playerIdRef.current,
    });
  }, [broadcastRouletteState]);

  const createPoll = useCallback(
    (
      question: string,
      options: string[],
      durationSec: number,
      imageDataUrl?: string,
      queueIfBusy = false
    ): { ok: boolean; reason?: string; queued?: boolean } => {
      if (roleRef.current === 'host' && hostEngineRef.current) {
        const res = hostEngineRef.current.createPoll(
          hostEngineRef.current.getHostPlayerId(),
          question,
          options,
          durationSec,
          imageDataUrl,
          queueIfBusy
        );
        if (res.ok) {
          broadcastPollState(hostEngineRef.current.getPollState());
        }
        return res;
      }

      if (!transportRef.current?.isConnected()) {
        return { ok: false, reason: 'Connexion perdue.' };
      }

      transportRef.current.sendToHost({
        type: 'CREATE_POLL',
        playerId: playerIdRef.current,
        question,
        options,
        durationSec,
        ...(imageDataUrl ? { imageDataUrl } : {}),
        queueIfBusy,
      });
      return { ok: true, queued: queueIfBusy };
    },
    [broadcastPollState]
  );

  const votePoll = useCallback(
    (pollId: string, optionId: string) => {
      soundEffects.playVoteTick(true);
      if (roleRef.current === 'host' && hostEngineRef.current) {
        if (
          hostEngineRef.current.votePoll(
            hostEngineRef.current.getHostPlayerId(),
            pollId,
            optionId
          )
        ) {
          broadcastPollState(hostEngineRef.current.getPollState());
        }
        return;
      }

      transportRef.current?.sendToHost({
        type: 'VOTE_POLL',
        playerId: playerIdRef.current,
        pollId,
        optionId,
      });
    },
    [broadcastPollState]
  );

  const placeBlackjackBet = useCallback(
    (amount: number): boolean => {
      if (roleRef.current === 'host' && hostEngineRef.current) {
        const ok = hostEngineRef.current.placeBlackjackBet(
          hostEngineRef.current.getHostPlayerId(),
          amount
        );
        if (ok) {
          broadcastBlackjackState(hostEngineRef.current.getBlackjackState());
        }
        return ok;
      }
      if (!transportRef.current?.isConnected()) return false;
      transportRef.current.sendToHost({
        type: 'BJ_PLACE_BET',
        playerId: playerIdRef.current,
        amount,
      });
      return true;
    },
    [broadcastBlackjackState]
  );

  const clearBlackjackBet = useCallback(() => {
    if (roleRef.current === 'host' && hostEngineRef.current) {
      if (
        hostEngineRef.current.clearBlackjackBet(hostEngineRef.current.getHostPlayerId()) > 0
      ) {
        broadcastBlackjackState(hostEngineRef.current.getBlackjackState());
      }
      return;
    }
    transportRef.current?.sendToHost({
      type: 'BJ_CLEAR_BET',
      playerId: playerIdRef.current,
    });
  }, [broadcastBlackjackState]);

  const startBlackjackNow = useCallback(() => {
    if (roleRef.current === 'host' && hostEngineRef.current) {
      if (hostEngineRef.current.startBlackjackNow(hostEngineRef.current.getHostPlayerId())) {
        broadcastBlackjackState(hostEngineRef.current.getBlackjackState());
      }
      return;
    }
    transportRef.current?.sendToHost({
      type: 'BJ_START_NOW',
      playerId: playerIdRef.current,
    });
  }, [broadcastBlackjackState]);

  const performBlackjackAction = useCallback(
    (action: BlackjackActionKind) => {
      if (roleRef.current === 'host' && hostEngineRef.current) {
        if (
          hostEngineRef.current.blackjackAction(
            hostEngineRef.current.getHostPlayerId(),
            action
          )
        ) {
          broadcastBlackjackState(hostEngineRef.current.getBlackjackState());
        }
        return;
      }
      transportRef.current?.sendToHost({
        type: 'BJ_ACTION',
        playerId: playerIdRef.current,
        action,
      });
    },
    [broadcastBlackjackState]
  );

  const leaveRoom = useCallback(() => {
    autoReconnectAbortRef.current = true;
    activeClientCredsRef.current = null;
    isReconnectingRef.current = false;
    setIsReconnecting(false);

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
    setChatMessages([]);
    setFloatingReactions([]);
    setMiniGameLeaderboards(createEmptyLeaderboards());
    setRouletteState(null);
    setPollState(null);
    setBlackjackState(null);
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

  const toggleReactionsMute = useCallback(() => {
    setIsReactionsMuted((prev) => {
      const next = !prev;
      reactionsMutedRef.current = next;
      if (next) {
        setFloatingReactions([]);
      }
      try {
        window.localStorage.setItem(REACTIONS_MUTE_KEY, String(next));
      } catch {
        // Ignorer
      }
      return next;
    });
  }, []);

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
    chatMessages,
    floatingReactions,
    miniGameLeaderboards,
    rouletteState,
    pollState,
    blackjackState,
    isConnecting,
    isReconnecting,
    connectionStatusText,
    errorMessage,
    toastEvent,
    hostClosedReason,
    isMuted,
    isReactionsMuted,
    restorableSession,
    defaultPseudo,
    createRoom,
    joinRoom,
    setLobbyGameMode,
    startGame,
    startNewRound,
    endRoundToResults,
    submitProposal,
    voteProposal,
    toggleFoundVote,
    surrenderCard,
    undercoverNextSpeaker,
    undercoverSkipDiscussion,
    undercoverCastVote,
    undercoverCloseVoting,
    sendChatMessage,
    sendReaction,
    reportMiniGameScore,
    placeRouletteBet,
    clearRouletteBets,
    createPoll,
    votePoll,
    placeBlackjackBet,
    clearBlackjackBet,
    startBlackjackNow,
    performBlackjackAction,
    leaveRoom,
    toggleMute,
    toggleReactionsMute,
    dismissRestorableSession,
    clearError,
    acknowledgeHostClosed,
  };
}
