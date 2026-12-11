import type { ClientToHostMessage, HostToClientMessage } from '../types/game';

export interface HostTransportHandlers {
  onClientConnected: (connectionId: string) => void;
  onClientMessage: (connectionId: string, message: ClientToHostMessage) => void;
  onClientDisconnected: (connectionId: string) => void;
  onTransportError?: (message: string) => void;
}

export interface ClientTransportHandlers {
  onHostMessage: (message: HostToClientMessage) => void;
  onHostDisconnected: (reason: string) => void;
  onTransportError?: (message: string) => void;
}

/**
 * Interface réseau abstraite permettant de remplacer PeerJS (WebRTC)
 * par un autre transport (Firebase, Supabase, WebSocket...) sans modifier
 * la logique du jeu.
 */
export interface INetworkTransport {
  hostRoom(roomCode: string, handlers: HostTransportHandlers): Promise<void>;
  joinRoom(roomCode: string, handlers: ClientTransportHandlers, timeoutMs?: number): Promise<void>;
  sendToClient(connectionId: string, message: HostToClientMessage): void;
  sendToHost(message: ClientToHostMessage): void;
  disconnect(): void;
  isConnected(): boolean;
}
