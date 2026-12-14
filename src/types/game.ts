export type GamePhase = 'HOME' | 'LOBBY' | 'SUBMISSION' | 'PLAYING' | 'RESULTS';

export type GameMode = 'qui-est-ce' | 'undercover';

export type UndercoverSubPhase = 'SPEAKING' | 'DISCUSSION' | 'VOTING' | 'REVEAL';

export interface UndercoverClueEntry {
  round: number;
  playerId: string;
  pseudo: string;
  clue: string;
}

export interface UndercoverVoteBreakdown {
  voterId: string;
  voterPseudo: string;
  targetId: string;
  targetPseudo: string;
}

export interface UndercoverRevealView {
  civilWord: string;
  civilImageUrl?: string;
  undercoverWord: string;
  undercoverImageUrl?: string;
  impostorId: string;
  impostorPseudo: string;
  eliminatedPlayerId: string | null;
  eliminatedPseudo: string | null;
  isTie: boolean;
  winner: 'civils' | 'impostor';
  voteBreakdown: UndercoverVoteBreakdown[];
}

export interface SanitizedUndercoverState {
  subPhase: UndercoverSubPhase;
  speakingRound: number;
  totalSpeakingRounds: number;
  turnOrder: string[];
  currentSpeakerIndex: number;
  currentSpeakerId: string | null;
  currentSpeakerPseudo: string | null;
  spokenPlayerIds: string[];
  phaseEndsAt: number | null;
  myWord: string;
  myWordImageUrl?: string;
  clues: UndercoverClueEntry[];
  votesByVoterId: Record<string, string>;
  votedCount: number;
  totalVoters: number;
  reveal: UndercoverRevealView | null;
}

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

export type SubmissionStage = 'PROPOSING' | 'VOTING';

export interface ProposalVoteCandidateView {
  candidateId: string;
  imageDataUrl: string;
  label?: string;
  voteCount: number;
  isOwnProposal: boolean;
}

export interface SubmissionProgressView {
  targetPlayerId: string;
  targetPseudo: string;
  currentTargetNumber: number;
  totalTargets: number;
  submittedCount: number;
  requiredCount: number;
  hasViewerSubmitted: boolean;
  stage: SubmissionStage;
  votingEndsAt: number | null;
  votingDurationSec: number;
  votedCount: number;
  totalVoters: number;
  viewerVotedCandidateId: string | null;
  /** Toujours `null` pour le joueur ciblé afin de ne jamais fuiter les images. */
  votingCandidates: ProposalVoteCandidateView[] | null;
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
  gameMode: GameMode;
  phase: GamePhase;
  roundNumber: number;
  viewerId: string;
  hostId: string;
  players: PublicPlayerView[];
  submission: SubmissionProgressView | null;
  undercover: SanitizedUndercoverState | null;
  canViewerSurrender: boolean;
  canHostEndRound: boolean;
  lastEvent: AnnouncementEvent | null;
}

export type ChatAttachmentKind = 'image' | 'gif' | 'audio';

export interface ChatAttachment {
  kind: ChatAttachmentKind;
  url: string;
  durationSec?: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderPseudo: string;
  avatarColor: string;
  text: string;
  attachment?: ChatAttachment;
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

export type MiniGameId = 'flappy' | 'aim' | 'dodge' | 'tetris' | 'roulette';

export interface MiniGameScoreEntry {
  playerId: string;
  pseudo: string;
  bestScore: number;
  updatedAt: number;
}

export type MiniGameLeaderboards = Record<MiniGameId, MiniGameScoreEntry[]>;

export type RoulettePhase = 'BETTING' | 'SPINNING' | 'RESULT';

export interface RouletteLiveBet {
  playerId: string;
  pseudo: string;
  betKey: string;
  amount: number;
}

export interface RoulettePlayerResult {
  playerId: string;
  pseudo: string;
  totalBet: number;
  totalWon: number;
  netProfit: number;
}

export interface RouletteState {
  roundId: number;
  phase: RoulettePhase;
  phaseEndsAt: number;
  bettingDurationSec: number;
  winningNumber: number | null;
  bets: RouletteLiveBet[];
  results: RoulettePlayerResult[];
  announcement: string | null;
  history: number[];
}

export interface PollOption {
  id: string;
  text: string;
  voterIds: string[];
}

export interface PollItem {
  id: string;
  question: string;
  imageDataUrl?: string;
  options: PollOption[];
  authorId: string;
  authorPseudo: string;
  durationSec: number;
  createdAt: number;
  endsAt: number | null;
  status: 'ACTIVE' | 'RESULT';
}

export interface PollState {
  activePoll: PollItem | null;
  queueCount: number;
  queuedQuestions: string[];
}

export type CardSuit = 'spades' | 'hearts' | 'diamonds' | 'clubs';

export interface PlayingCard {
  rank: string;
  suit: CardSuit;
  hidden?: boolean;
}

export type BlackjackPhase = 'BETTING' | 'PLAYER_TURNS' | 'DEALER_TURN' | 'RESULT';

export type BlackjackSeatStatus =
  | 'waiting'
  | 'betting'
  | 'playing'
  | 'stood'
  | 'blackjack'
  | 'busted';

export type BlackjackOutcome = 'blackjack' | 'win' | 'push' | 'lose' | null;

export type BlackjackActionKind = 'hit' | 'stand' | 'double';

export interface BlackjackSeat {
  playerId: string;
  pseudo: string;
  bet: number;
  cards: PlayingCard[];
  total: number;
  isSoft: boolean;
  status: BlackjackSeatStatus;
  outcome: BlackjackOutcome;
  payout: number;
  doubled: boolean;
}

export interface BlackjackState {
  roundId: number;
  phase: BlackjackPhase;
  phaseEndsAt: number | null;
  activeTurnPlayerId: string | null;
  dealerCards: PlayingCard[];
  dealerTotal: number;
  seats: BlackjackSeat[];
  announcement: string | null;
}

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
      type: 'VOTE_PROPOSAL';
      playerId: string;
      targetPlayerId: string;
      candidateId: string;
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
      attachment?: ChatAttachment;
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
      type: 'ROULETTE_PLACE_BET';
      playerId: string;
      betKey: string;
      amount: number;
    }
  | {
      type: 'ROULETTE_CLEAR_BETS';
      playerId: string;
    }
  | {
      type: 'CREATE_POLL';
      playerId: string;
      question: string;
      options: string[];
      durationSec: number;
      imageDataUrl?: string;
      queueIfBusy?: boolean;
    }
  | {
      type: 'VOTE_POLL';
      playerId: string;
      pollId: string;
      optionId: string;
    }
  | {
      type: 'BJ_PLACE_BET';
      playerId: string;
      amount: number;
    }
  | {
      type: 'BJ_CLEAR_BET';
      playerId: string;
    }
  | {
      type: 'BJ_START_NOW';
      playerId: string;
    }
  | {
      type: 'BJ_ACTION';
      playerId: string;
      action: BlackjackActionKind;
    }
  | {
      type: 'UC_NEXT_SPEAKER';
      playerId: string;
      clue?: string;
    }
  | {
      type: 'UC_SKIP_DISCUSSION';
      playerId: string;
    }
  | {
      type: 'UC_CAST_VOTE';
      playerId: string;
      targetPlayerId: string;
    }
  | {
      type: 'UC_CLOSE_VOTING';
      playerId: string;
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
      rouletteState?: RouletteState;
      pollState?: PollState;
      blackjackState?: BlackjackState;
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
      type: 'ROULETTE_STATE_SYNC';
      rouletteState: RouletteState;
    }
  | {
      type: 'POLL_STATE_SYNC';
      pollState: PollState;
    }
  | {
      type: 'BJ_STATE_SYNC';
      blackjackState: BlackjackState;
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
  gameMode?: GameMode;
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
