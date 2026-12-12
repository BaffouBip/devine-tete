import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import type { ClientToHostMessage, HostToClientMessage } from '../types/game';
import { normalizeRoomCode } from '../utils/roomCode';
import { MqttRelayNetworkService } from './mqttRelayTransport';
import type {
  ClientTransportHandlers,
  HostTransportHandlers,
  INetworkTransport,
} from './networkTypes';

const HOST_PEER_PREFIX = 'devinetete-v1-';
const P2P_GRACE_MS = 2200;

const PEER_OPTIONS: PeerOptions = {
  debug: 1,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      { urls: 'stun:stun.relay.metered.ca:80' },
    ],
  },
};

export function getHostPeerId(roomCode: string): string {
  return `${HOST_PEER_PREFIX}${normalizeRoomCode(roomCode)}`;
}

/**
 * Implémentation PeerJS (WebRTC DataChannels) en topologie en étoile Host-Authoritative.
 */
export class PeerJSNetworkService implements INetworkTransport {
  private peer: Peer | null = null;
  private hostConnection: DataConnection | null = null;
  private clientConnections = new Map<string, DataConnection>();
  private role: 'host' | 'client' | null = null;
  private isDisconnecting = false;
  private unloadHandler: ((ev: Event) => void) | null = null;
  private visibilityHandler: (() => void) | null = null;

  public isConnected(): boolean {
    if (!this.peer || this.peer.destroyed) return false;
    if (this.role === 'host') return true;
    if (this.role === 'client') return Boolean(this.hostConnection && this.hostConnection.open);
    return false;
  }

  public async hostRoom(roomCode: string, handlers: HostTransportHandlers): Promise<void> {
    this.disconnect();
    this.isDisconnecting = false;
    this.role = 'host';

    const hostPeerId = getHostPeerId(roomCode);

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const peer = new Peer(hostPeerId, PEER_OPTIONS);
      this.peer = peer;
      this.registerUnloadCleanup();

      const startupTimer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.disconnect();
          reject(
            new Error(
              'Impossible de joindre le serveur de signalisation PeerJS dans le délai imparti (10s).'
            )
          );
        }
      }, 10000);

      peer.on('open', () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(startupTimer);
        resolve();
      });

      peer.on('connection', (conn: DataConnection) => {
        const connectionId = conn.connectionId || conn.peer;
        this.clientConnections.set(connectionId, conn);

        let notifiedOpen = false;
        const notifyConnected = () => {
          if (notifiedOpen) return;
          notifiedOpen = true;
          handlers.onClientConnected(connectionId);
        };

        if (conn.open) {
          notifyConnected();
        } else {
          conn.on('open', notifyConnected);
        }

        conn.on('data', (raw: unknown) => {
          notifyConnected();
          if (isClientToHostMessage(raw)) {
            handlers.onClientMessage(connectionId, raw);
          }
        });

        conn.on('close', () => {
          this.clientConnections.delete(connectionId);
          handlers.onClientDisconnected(connectionId);
        });

        conn.on('error', () => {
          this.clientConnections.delete(connectionId);
          handlers.onClientDisconnected(connectionId);
        });
      });

      peer.on('disconnected', () => {
        if (!this.isDisconnecting && this.peer === peer && !peer.destroyed) {
          try {
            peer.reconnect();
          } catch {
            // Ignorer si déjà en cours de fermeture
          }
        }
      });

      peer.on('error', (err: Error & { type?: string }) => {
        const errType = err.type ?? '';
        if (!settled) {
          settled = true;
          window.clearTimeout(startupTimer);
          const friendlyMessage =
            errType === 'unavailable-id'
              ? 'Ce code de salle est déjà utilisé. Choisissez un autre code ou générez-en un nouveau.'
              : errType === 'network' || errType === 'server-error' || errType === 'socket-error'
                ? 'Erreur de connexion au serveur de signalisation WebRTC. Vérifiez votre accès internet.'
                : `Erreur réseau lors de la création de la salle (${err.message}).`;
          this.disconnect();
          reject(new Error(friendlyMessage));
          return;
        }

        if (!this.isDisconnecting && handlers.onTransportError) {
          handlers.onTransportError(`Incident réseau PeerJS (${errType || err.message}).`);
        }
      });
    });
  }

  public async joinRoom(
    roomCode: string,
    handlers: ClientTransportHandlers,
    timeoutMs = 10000
  ): Promise<void> {
    this.disconnect();
    this.isDisconnecting = false;
    this.role = 'client';

    const normalizedCode = normalizeRoomCode(roomCode);
    const hostPeerId = getHostPeerId(normalizedCode);

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const peer = new Peer(PEER_OPTIONS);
      this.peer = peer;
      this.registerUnloadCleanup();

      const cleanupFailure = (message: string) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutTimer);
        this.disconnect();
        reject(new Error(message));
      };

      const timeoutTimer = window.setTimeout(() => {
        cleanupFailure(
          `Délai de connexion dépassé (${Math.round(timeoutMs / 1000)}s). Vérifiez le code « ${normalizedCode} » ou votre connexion réseau.`
        );
      }, timeoutMs);

      peer.on('open', () => {
        if (settled || this.isDisconnecting) return;
        const conn = peer.connect(hostPeerId, { reliable: true });
        this.hostConnection = conn;

        conn.on('open', () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeoutTimer);
          resolve();
        });

        conn.on('data', (raw: unknown) => {
          if (isHostToClientMessage(raw)) {
            handlers.onHostMessage(raw);
          }
        });

        conn.on('close', () => {
          if (!settled) {
            cleanupFailure(
              `Impossible d'établir le canal avec la salle « ${normalizedCode} ».`
            );
            return;
          }
          if (!this.isDisconnecting) {
            handlers.onHostDisconnected(
              "La connexion avec l'hôte de la salle a été interrompue."
            );
          }
        });

        conn.on('error', () => {
          if (!settled) {
            cleanupFailure(
              `Erreur lors de l'ouverture du canal WebRTC vers « ${normalizedCode} ».`
            );
            return;
          }
          if (!this.isDisconnecting) {
            handlers.onHostDisconnected("La connexion WebRTC avec l'hôte a été perdue.");
          }
        });
      });

      peer.on('error', (err: Error & { type?: string }) => {
        const errType = err.type ?? '';
        if (errType === 'peer-unavailable') {
          cleanupFailure(
            `Aucune salle active trouvée avec le code « ${normalizedCode} ». Vérifiez le code auprès de l'hôte.`
          );
          return;
        }

        if (!settled) {
          const msg =
            errType === 'network' || errType === 'server-error' || errType === 'socket-error'
              ? 'Impossible de contacter le serveur PeerJS. Vérifiez votre connexion internet.'
              : `Erreur lors de la connexion à la salle (${err.message}).`;
          cleanupFailure(msg);
          return;
        }

        if (!this.isDisconnecting && handlers.onTransportError) {
          handlers.onTransportError(`Alerte réseau (${errType || err.message}).`);
        }
      });
    });
  }

  public sendToClient(connectionId: string, message: HostToClientMessage): void {
    const conn = this.clientConnections.get(connectionId);
    if (!conn) return;

    if (conn.open) {
      conn.send(message);
    } else {
      conn.once('open', () => {
        if (conn.open && !this.isDisconnecting) {
          conn.send(message);
        }
      });
    }
  }

  public sendToHost(message: ClientToHostMessage): void {
    const conn = this.hostConnection;
    if (!conn) return;

    if (conn.open) {
      conn.send(message);
    } else {
      conn.once('open', () => {
        if (conn.open && !this.isDisconnecting) {
          conn.send(message);
        }
      });
    }
  }

  public disconnect(): void {
    this.isDisconnecting = true;
    this.unregisterUnloadCleanup();

    if (this.hostConnection) {
      try {
        this.hostConnection.close();
      } catch {
        // Ignorer
      }
      this.hostConnection = null;
    }

    for (const conn of this.clientConnections.values()) {
      try {
        conn.close();
      } catch {
        // Ignorer
      }
    }
    this.clientConnections.clear();

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // Ignorer
      }
      this.peer = null;
    }

    this.role = null;
  }

  private registerUnloadCleanup(): void {
    this.unregisterUnloadCleanup();
    if (typeof window === 'undefined') return;

    this.unloadHandler = (ev: Event) => {
      // Sur mobile/bfcache, pagehide avec persisted=true signifie mise en veille temporaire
      if (ev.type === 'pagehide' && (ev as PageTransitionEvent).persisted) {
        return;
      }
      if (this.peer && !this.peer.destroyed) {
        try {
          this.peer.destroy();
        } catch {
          // Ignorer
        }
      }
    };

    this.visibilityHandler = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        !this.isDisconnecting &&
        this.peer &&
        !this.peer.destroyed &&
        this.peer.disconnected
      ) {
        try {
          this.peer.reconnect();
        } catch {
          // Ignorer
        }
      }
    };

    window.addEventListener('beforeunload', this.unloadHandler);
    window.addEventListener('pagehide', this.unloadHandler);
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  private unregisterUnloadCleanup(): void {
    if (typeof window === 'undefined') return;
    if (this.unloadHandler) {
      window.removeEventListener('beforeunload', this.unloadHandler);
      window.removeEventListener('pagehide', this.unloadHandler);
      this.unloadHandler = null;
    }
    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
  }
}

/**
 * Transport hybride automatique :
 * - Côté Hôte : écoute simultanément en WebRTC (PeerJS) ET sur le relais WSS chiffré (MQTT/WSS),
 *   permettant à des joueurs en P2P direct et en 4G/NAT symétrique de jouer dans la même partie.
 * - Côté Client : privilégie le P2P direct pendant 2,2s puis bascule automatiquement en parallèle
 *   sur le relais WSS chiffré si le NAT bloque le WebRTC.
 */
export class HybridNetworkService implements INetworkTransport {
  private role: 'host' | 'client' | null = null;
  private isDisconnecting = false;

  private peerService: PeerJSNetworkService | null = null;
  private relayService: MqttRelayNetworkService | null = null;
  private activeClientService: INetworkTransport | null = null;

  public isConnected(): boolean {
    if (this.isDisconnecting) return false;
    if (this.role === 'host') {
      return Boolean(this.peerService?.isConnected() || this.relayService?.isConnected());
    }
    if (this.role === 'client') {
      return Boolean(this.activeClientService?.isConnected());
    }
    return false;
  }

  public async hostRoom(roomCode: string, handlers: HostTransportHandlers): Promise<void> {
    this.disconnect();
    this.isDisconnecting = false;
    this.role = 'host';

    const peer = new PeerJSNetworkService();
    const relay = new MqttRelayNetworkService();
    this.peerService = peer;
    this.relayService = relay;

    const peerHandlers: HostTransportHandlers = {
      onClientConnected: (cid) => handlers.onClientConnected(`p2p:${cid}`),
      onClientMessage: (cid, msg) => handlers.onClientMessage(`p2p:${cid}`, msg),
      onClientDisconnected: (cid) => handlers.onClientDisconnected(`p2p:${cid}`),
    };

    const relayHandlers: HostTransportHandlers = {
      onClientConnected: (cid) => handlers.onClientConnected(`wss:${cid}`),
      onClientMessage: (cid, msg) => handlers.onClientMessage(`wss:${cid}`, msg),
      onClientDisconnected: (cid) => handlers.onClientDisconnected(`wss:${cid}`),
    };

    let peerReady = false;
    let relayReady = false;
    let peerErr: string | null = null;
    let relayErr: string | null = null;

    const peerPromise = peer
      .hostRoom(roomCode, peerHandlers)
      .then(() => {
        peerReady = true;
      })
      .catch((err) => {
        peerErr = err instanceof Error ? err.message : 'Erreur PeerJS';
        if (peerErr.includes('déjà utilisé')) {
          throw err;
        }
      });

    const relayPromise = relay
      .hostRoom(roomCode, relayHandlers)
      .then(() => {
        relayReady = true;
      })
      .catch((err) => {
        relayErr = err instanceof Error ? err.message : 'Erreur Relais WSS';
        if (relayErr.includes('déjà utilisé')) {
          throw err;
        }
      });

    // Attend la fin des deux ou bascule dès que l'un est prêt et que le second dépasse 3s
    const waitGrace = new Promise<void>((resolve) => {
      window.setTimeout(resolve, 3500);
    });

    try {
      await Promise.race([
        Promise.all([peerPromise, relayPromise]),
        Promise.all([
          Promise.race([peerPromise, relayPromise]),
          waitGrace,
        ]),
      ]);
    } catch (err) {
      // Conflit explicite (code de salle déjà occupé)
      this.disconnect();
      throw err;
    }

    if (!peerReady && !relayReady) {
      // Si l'un des deux est encore en train de démarrer après 3,5s, on attend la complétion totale
      await Promise.allSettled([peerPromise, relayPromise]);
    }

    if (!peerReady && !relayReady) {
      this.disconnect();
      throw new Error(
        relayErr || peerErr || 'Impossible de créer la salle (réseau inaccessible).'
      );
    }
  }

  public async joinRoom(
    roomCode: string,
    handlers: ClientTransportHandlers,
    timeoutMs = 15000
  ): Promise<void> {
    this.disconnect();
    this.isDisconnecting = false;
    this.role = 'client';

    const normalizedCode = normalizeRoomCode(roomCode);
    const forcedMode =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('transport')
        : null;

    if (forcedMode === 'relay') {
      const relay = new MqttRelayNetworkService();
      this.relayService = relay;
      await relay.joinRoom(normalizedCode, handlers, timeoutMs);
      this.activeClientService = relay;
      return;
    }

    if (forcedMode === 'p2p') {
      const peer = new PeerJSNetworkService();
      this.peerService = peer;
      await peer.joinRoom(normalizedCode, handlers, timeoutMs);
      this.activeClientService = peer;
      return;
    }

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let peerDone = false;
      let relayStarted = false;
      let relayDone = false;
      let peerErrorMsg: string | null = null;
      let relayErrorMsg: string | null = null;
      let fallbackTimer: number | null = null;

      const peer = new PeerJSNetworkService();
      const relay = new MqttRelayNetworkService();
      this.peerService = peer;
      this.relayService = relay;

      const wrappedPeerHandlers: ClientTransportHandlers = {
        onHostMessage: (msg) => {
          if (this.activeClientService === peer) {
            handlers.onHostMessage(msg);
          }
        },
        onHostDisconnected: (reason) => {
          if (this.activeClientService === peer && !this.isDisconnecting) {
            handlers.onHostDisconnected(reason);
          }
        },
      };

      const wrappedRelayHandlers: ClientTransportHandlers = {
        onHostMessage: (msg) => {
          if (this.activeClientService === relay) {
            handlers.onHostMessage(msg);
          }
        },
        onHostDisconnected: (reason) => {
          if (this.activeClientService === relay && !this.isDisconnecting) {
            handlers.onHostDisconnected(reason);
          }
        },
      };

      const winWith = (winner: INetworkTransport, loser: INetworkTransport) => {
        if (settled || this.isDisconnecting) return;
        settled = true;
        if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
        window.clearTimeout(overallTimer);
        this.activeClientService = winner;
        loser.disconnect();
        resolve();
      };

      const maybeFailBoth = () => {
        if (settled || !peerDone || !relayDone) return;
        settled = true;
        if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
        window.clearTimeout(overallTimer);
        this.disconnect();
        if (peerErrorMsg && peerErrorMsg.includes('Aucune salle active')) {
          reject(new Error(peerErrorMsg));
          return;
        }
        reject(
          new Error(
            relayErrorMsg ||
              peerErrorMsg ||
              `Impossible de rejoindre la salle « ${normalizedCode} ».`
          )
        );
      };

      const overallTimer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
        this.disconnect();
        if (peerErrorMsg && peerErrorMsg.includes('Aucune salle active')) {
          reject(new Error(peerErrorMsg));
          return;
        }
        reject(
          new Error(
            `Délai de connexion dépassé (${Math.round(timeoutMs / 1000)}s). Vérifiez le code « ${normalizedCode} » ou votre connexion réseau.`
          )
        );
      }, timeoutMs);

      const startRelayFallback = () => {
        if (settled || this.isDisconnecting || relayStarted) return;
        relayStarted = true;
        relay
          .joinRoom(normalizedCode, wrappedRelayHandlers, Math.max(6000, timeoutMs - 1500))
          .then(() => {
            if (settled || this.isDisconnecting) {
              relay.disconnect();
              return;
            }
            winWith(relay, peer);
          })
          .catch((err) => {
            relayDone = true;
            relayErrorMsg = err instanceof Error ? err.message : 'Échec du relais WSS';
            maybeFailBoth();
          });
      };

      // Démarre PeerJS P2P immédiatement, puis lance le relais WSS en parallèle après 2,2s
      peer
        .joinRoom(normalizedCode, wrappedPeerHandlers, timeoutMs)
        .then(() => {
          if (settled || this.isDisconnecting) {
            peer.disconnect();
            return;
          }
          winWith(peer, relay);
        })
        .catch((err) => {
          peerDone = true;
          peerErrorMsg = err instanceof Error ? err.message : 'Échec PeerJS';
          if (!settled && !relayStarted) {
            // Si PeerJS échoue tôt (ex: NAT strict ou signaling indisponible), bascule immédiatement
            startRelayFallback();
          } else {
            maybeFailBoth();
          }
        });

      fallbackTimer = window.setTimeout(startRelayFallback, P2P_GRACE_MS);
    });
  }

  public sendToClient(connectionId: string, message: HostToClientMessage): void {
    if (connectionId.startsWith('p2p:')) {
      this.peerService?.sendToClient(connectionId.slice(4), message);
    } else if (connectionId.startsWith('wss:')) {
      this.relayService?.sendToClient(connectionId.slice(4), message);
    }
  }

  public sendToHost(message: ClientToHostMessage): void {
    this.activeClientService?.sendToHost(message);
  }

  public disconnect(): void {
    this.isDisconnecting = true;
    this.peerService?.disconnect();
    this.relayService?.disconnect();
    this.peerService = null;
    this.relayService = null;
    this.activeClientService = null;
    this.role = null;
  }
}

function isClientToHostMessage(payload: unknown): payload is ClientToHostMessage {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'type' in payload &&
    typeof (payload as { type: unknown }).type === 'string'
  );
}

function isHostToClientMessage(payload: unknown): payload is HostToClientMessage {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'type' in payload &&
    typeof (payload as { type: unknown }).type === 'string'
  );
}

export function createNetworkService(): INetworkTransport {
  return new HybridNetworkService();
}
