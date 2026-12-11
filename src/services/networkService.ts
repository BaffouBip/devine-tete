import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import type { ClientToHostMessage, HostToClientMessage } from '../types/game';
import { normalizeRoomCode } from '../utils/roomCode';
import type {
  ClientTransportHandlers,
  HostTransportHandlers,
  INetworkTransport,
} from './networkTypes';

const HOST_PEER_PREFIX = 'devinetete-v1-';

const PEER_OPTIONS: PeerOptions = {
  debug: 1,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
    ],
  },
};

export function getHostPeerId(roomCode: string): string {
  return `${HOST_PEER_PREFIX}${normalizeRoomCode(roomCode)}`;
}

/**
 * Implémentation PeerJS (WebRTC DataChannels) en topologie en étoile Host-Authoritative.
 * Aucun autre module du projet ne doit importer `peerjs` directement.
 */
export class PeerJSNetworkService implements INetworkTransport {
  private peer: Peer | null = null;
  private hostConnection: DataConnection | null = null;
  private clientConnections = new Map<string, DataConnection>();
  private role: 'host' | 'client' | null = null;
  private isDisconnecting = false;
  private unloadHandler: (() => void) | null = null;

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
        // Si le serveur de signalisation coupe temporairement mais que l'hôte est toujours actif,
        // on tente une reconnexion silencieuse pour accepter de nouveaux joueurs.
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

    this.unloadHandler = () => {
      if (this.peer && !this.peer.destroyed) {
        try {
          this.peer.destroy();
        } catch {
          // Ignorer
        }
      }
    };

    window.addEventListener('beforeunload', this.unloadHandler);
    window.addEventListener('pagehide', this.unloadHandler);
  }

  private unregisterUnloadCleanup(): void {
    if (typeof window === 'undefined' || !this.unloadHandler) return;
    window.removeEventListener('beforeunload', this.unloadHandler);
    window.removeEventListener('pagehide', this.unloadHandler);
    this.unloadHandler = null;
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
  return new PeerJSNetworkService();
}
