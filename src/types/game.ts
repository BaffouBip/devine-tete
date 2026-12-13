export type GamePhase = 'HOME' | 'LOBBY' | 'SUBMISSION' | 'PLAYING' | 'RESULTS';

export type PlayerRoundStatus = 'guessing' | 'found' | 'surrendered';

/**
 * Représentation interne complète (stockée uniquement chez l'Hôte).
 * Ne doit jamais être sérialisée et envoyée telle quelle aux clients.
 */
export interface SecretAssignedCard {
  imageDataUrl: string;
  label?: string;
  proposedByPlayerId: string;
  proposedByPseudo: string;
}

/**
 * Représentation filtrée d'une carte visible par un joueur donné.
 * `proposedByPseudo` reste `undefined` pendant PLAYING et n'est révélé qu'en RESULTS.
 */
export interface VisibleCard {
  imageDataUrl: string;
  label?: string;
  proposedByPseudo?: string;
}

export interface PublicPlayerView {
  id: string;
  pseudo: string;
  isHost: boolean;
  connected: boolean;
  avatarColor: string;
  status: PlayerRoundStatus;
  foundRank: number | null;
  foundVotes: string[];
  requiredVotes: number;
  hasAssignedCard: boolean;
  /** Toujours `null` pour sa propre carte tant que status === 'guessing' en PLAYING. */
  card: VisibleCard | null;
}

export interface SubmissionProgressView {
  targetPlayerId: string;
  targetPseudo: string;
  currentTargetNumber: number;
  totalTargets: number;
  submittedCount: number;
  requiredCount: number;
  hasViewerSubmitted: boolean;
}

export interface AnnouncementEvent {
  id: string;
  type: 'CARD_FOUND' | 'ROUND_STARTED' | 'PLAYER_SURRENDERED' | 'PLAYER_LEFT' | 'INFO';
  message: string;
  playerId?: string;
  rank?: number;
  timestamp: number;
}

export interface SanitizedGameState {
  roomCode: string;
  phase: GamePhase;
  roundNumber: number;
  viewerId: string;
  hostId: string;
  players: PublicPlayerView[];
  submission: SubmissionProgressView | null;
  canViewerSurrender: boolean;
  canHostEndRound: boolean;
  lastEvent: AnnouncementEvent | null;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderPseudo: string;
  avatarColor: string;
  text: string;
  timestamp: number;
}

export interface FloatingReaction {
  id: string;
  emoji: string;
  label?: string;
  senderId: string;
  senderPseudo: string;
  xPercent: number;
  timestamp: number;
}

export type MiniGameId = 'flappy' | 'aim' | 'dodge' | 'tetris';

export interface MiniGameScoreEntry {
  playerId: string;
  pseudo: string;
  bestScore: number;
  updatedAt: number;
}

export type MiniGameLeaderboards = Record<MiniGameId, MiniGameScoreEntry[]>;

export type ClientToHostMessage =
  | {
      type: 'JOIN_REQUEST';
      playerId: string;
      pseudo: string;
    }
  | {
      type: 'SUBMIT_PROPOSAL';
      playerId: string;
      targetPlayerId: string;
      imageDataUrl: string;
      label?: string;
    }
  | {
      type: 'TOGGLE_FOUND_VOTE';
      playerId: string;
      targetPlayerId: string;
    }
  | {
      type: 'SURRENDER_CARD';
      playerId: string;
    }
  | {
      type: 'LEAVE_ROOM';
      playerId: string;
    }
  | {
      type: 'CHAT_MESSAGE';
      playerId: string;
      text: string;
    }
  | {
      type: 'SEND_REACTION';
      playerId: string;
      emoji: string;
      label?: string;
    }
  | {
      type: 'UPDATE_MINIGAME_SCORE';
      playerId: string;
      gameId: MiniGameId;
      score: number;
    }
  | {
      type: 'PING';
      sentAt: number;
    };

export type HostToClientMessage =
  | {
      type: 'JOIN_ACCEPTED';
      playerId: string;
      pseudo: string;
      state: SanitizedGameState;
      chatHistory?: ChatMessage[];
      miniGameLeaderboards?: MiniGameLeaderboards;
    }
  | {
      type: 'JOIN_REJECTED';
      reason: string;
    }
  | {
      type: 'STATE_SYNC';
      state: SanitizedGameState;
    }
  | {
      type: 'PROPOSAL_ACK';
      targetPlayerId: string;
      accepted: boolean;
      reason?: string;
    }
  | {
      type: 'ROOM_CLOSED';
      reason: string;
    }
  | {
      type: 'CHAT_BROADCAST';
      message: ChatMessage;
    }
  | {
      type: 'REACTION_BROADCAST';
      reaction: FloatingReaction;
    }
  | {
      type: 'MINIGAME_LEADERBOARD_SYNC';
      gameId: MiniGameId;
      leaderboard: MiniGameScoreEntry[];
    }
  | {
      type: 'PONG';
      sentAt: number;
    };

export interface AdminPlayerSnapshot {
  id: string;
  pseudo: string;
  isHost: boolean;
  connected: boolean;
  avatarColor: string;
  status: PlayerRoundStatus;
  foundRank: number | null;
  voteCount: number;
  requiredVotes: number;
  card: {
    imageDataUrl: string;
    label?: string;
    proposedByPseudo: string;
  } | null;
}

export interface AdminRoomSnapshot {
  roomCode: string;
  phase: GamePhase;
  roundNumber: number;
  hostPseudo: string;
  updatedAt: number;
  players: AdminPlayerSnapshot[];
  submissionTargetPseudo?: string;
  submissionProgress?: string;
}

export interface AdminVisitorInfo {
  visitorId: string;
  device: 'Mobile' | 'PC';
  inRoom: boolean;
  roomCode?: string;
  lastSeen: number;
}
