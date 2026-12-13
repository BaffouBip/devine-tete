import { BlackjackLoopController } from '../game/blackjackLoop';
import { RouletteLoopController } from '../game/rouletteLoop';
import type {
  AdminPlayerSnapshot,
  AdminRoomSnapshot,
  AnnouncementEvent,
  BlackjackActionKind,
  BlackjackState,
  ChatAttachment,
  ChatMessage,
  FloatingReaction,
  GamePhase,
  MiniGameId,
  MiniGameLeaderboards,
  MiniGameScoreEntry,
  PlayerRoundStatus,
  PollItem,
  PollState,
  ProposalVoteCandidateView,
  PublicPlayerView,
  RouletteState,
  SanitizedGameState,
  SecretAssignedCard,
  SubmissionProgressView,
  SubmissionStage,
  VisibleCard,
} from '../types/game';

const AVATAR_PALETTE = [
  'from-zinc-600 to-zinc-800',
  'from-neutral-500 to-neutral-700',
  'from-stone-600 to-stone-800',
  'from-zinc-500 to-zinc-700',
  'from-neutral-600 to-neutral-800',
  'from-stone-500 to-stone-700',
  'from-zinc-700 to-zinc-900',
  'from-neutral-700 to-neutral-900',
];

const MAX_PLAYERS = 8;
export const PROPOSAL_VOTING_DURATION_MS = 30_000;
const ALLOWED_REACTION_EMOJIS = new Set(['🔥', '❄️', '😂', '💀', '🤯', '👏']);
const VALID_MINI_GAMES = new Set<MiniGameId>([
  'flappy',
  'aim',
  'dodge',
  'tetris',
  'roulette',
]);

interface HostPlayerRecord {
  id: string;
  connectionId: string | null;
  pseudo: string;
  isHost: boolean;
  connected: boolean;
  avatarColor: string;
  status: PlayerRoundStatus;
  foundRank: number | null;
  foundVotes: Set<string>;
}

interface PendingProposal {
  proposerId: string;
  proposerPseudo: string;
  imageDataUrl: string;
  label?: string;
}

interface VotingCandidateRecord {
  candidateId: string;
  proposal: PendingProposal;
}

export function formatOrdinalFr(rank: number): string {
  return rank === 1 ? '1er' : `${rank}ème`;
}

function getCryptoRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    // Échantillonnage par rejet sur 32 bits pour un tirage strictement uniforme sans biais modulo
    const range = 0x100000000;
    const limit = range - (range % maxExclusive);
    const arr = new Uint32Array(1);
    let value = 0;
    do {
      crypto.getRandomValues(arr);
      value = arr[0];
    } while (value >= limit);
    return value % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

function shuffleCrypto<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = getCryptoRandomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Moteur de jeu Host-Authoritative.
 * Conserve toutes les cartes secrètes et propositions en mémoire uniquement chez l'Hôte,
 * et génère une vue nettoyée par destinataire via `buildSanitizedStateForPlayer`.
 */
export class HostGameEngine {
  private roomCode: string;
  private phase: GamePhase = 'LOBBY';
  private roundNumber = 1;
  private hostPlayerId: string;
  private players: HostPlayerRecord[] = [];
  private assignmentOrder: string[] = [];
  private currentTargetIndex = 0;
  private submissionStage: SubmissionStage = 'PROPOSING';
  private proposalsPool = new Map<string, PendingProposal>();
  private votingCandidates: VotingCandidateRecord[] = [];
  private proposalVotes = new Map<string, string>();
  private votingEndsAt: number | null = null;
  private secretAssignments = new Map<string, SecretAssignedCard>();
  private rankCounter = 0;
  private lastEvent: AnnouncementEvent | null = null;
  private colorIndex = 0;
  private chatHistory: ChatMessage[] = [];
  private lastReactionAtByPlayer = new Map<string, number>();
  private miniGameScores: Record<MiniGameId, Map<string, MiniGameScoreEntry>> = {
    flappy: new Map(),
    aim: new Map(),
    dodge: new Map(),
    tetris: new Map(),
    roulette: new Map(),
  };
  private rouletteLoop = new RouletteLoopController();
  private blackjackLoop = new BlackjackLoopController();
  private activePoll: PollItem | null = null;
  private pollQueue: PollItem[] = [];

  constructor(roomCode: string, hostPlayerId: string, hostPseudo: string) {
    this.roomCode = roomCode;
    this.hostPlayerId = hostPlayerId;
    this.players.push({
      id: hostPlayerId,
      connectionId: null,
      pseudo: this.normalizePseudo(hostPseudo),
      isHost: true,
      connected: true,
      avatarColor: this.nextAvatarColor(),
      status: 'guessing',
      foundRank: null,
      foundVotes: new Set<string>(),
    });
    this.syncBlackjackRoster();
  }

  public getRoomCode(): string {
    return this.roomCode;
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public getHostPlayerId(): string {
    return this.hostPlayerId;
  }

  public getChatHistory(): ChatMessage[] {
    return [...this.chatHistory];
  }

  private sanitizeChatAttachment(
    raw: ChatAttachment | null | undefined
  ): ChatAttachment | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const url = typeof raw.url === 'string' ? raw.url.trim() : '';
    if (!url) return undefined;

    if (raw.kind === 'image') {
      if (
        (url.startsWith('data:image/') && url.length <= 220 * 1024) ||
        (url.startsWith('https://') && url.length <= 500)
      ) {
        return { kind: 'image', url };
      }
      return undefined;
    }

    if (raw.kind === 'gif') {
      if (
        (url.startsWith('https://') && url.length <= 500) ||
        (url.startsWith('data:image/gif') && url.length <= 450 * 1024)
      ) {
        return { kind: 'gif', url };
      }
      return undefined;
    }

    if (raw.kind === 'audio') {
      if (
        (url.startsWith('data:audio/') || url.startsWith('data:video/webm')) &&
        url.length <= 360 * 1024
      ) {
        const durationSec =
          typeof raw.durationSec === 'number' && Number.isFinite(raw.durationSec)
            ? Math.max(1, Math.min(30, Math.round(raw.durationSec)))
            : undefined;
        return durationSec !== undefined
          ? { kind: 'audio', url, durationSec }
          : { kind: 'audio', url };
      }
      return undefined;
    }

    return undefined;
  }

  public addChatMessage(
    senderId: string,
    rawText: string,
    rawAttachment?: ChatAttachment | null
  ): ChatMessage | null {
    const cleanText =
      typeof rawText === 'string' ? rawText.trim().replace(/\s+/g, ' ').slice(0, 250) : '';
    const cleanAttachment = this.sanitizeChatAttachment(rawAttachment);
    if (!cleanText && !cleanAttachment) return null;

    const sender = this.players.find((p) => p.id === senderId && p.connected);
    if (!sender) return null;

    const msg: ChatMessage = {
      id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      senderId: sender.id,
      senderPseudo: sender.pseudo,
      avatarColor: sender.avatarColor,
      text: cleanText,
      ...(cleanAttachment ? { attachment: cleanAttachment } : {}),
      timestamp: Date.now(),
    };

    this.chatHistory.push(msg);
    if (this.chatHistory.length > 50) {
      this.chatHistory = this.chatHistory.slice(-50);
    }
    return msg;
  }

  public createReaction(
    senderId: string,
    emoji: string,
    rawLabel?: string
  ): FloatingReaction | null {
    if (!ALLOWED_REACTION_EMOJIS.has(emoji)) return null;

    const sender = this.players.find((p) => p.id === senderId && p.connected);
    if (!sender) return null;

    const now = Date.now();
    const lastAt = this.lastReactionAtByPlayer.get(senderId) ?? 0;
    if (now - lastAt < 350) return null;
    this.lastReactionAtByPlayer.set(senderId, now);

    const cleanLabel = rawLabel?.trim().slice(0, 16) || undefined;
    const xPercent = 14 + getCryptoRandomInt(73);

    return {
      id: `rx_${now}_${Math.random().toString(36).slice(2, 7)}`,
      emoji,
      label: cleanLabel,
      senderId: sender.id,
      senderPseudo: sender.pseudo,
      xPercent,
      timestamp: now,
    };
  }

  public getMiniGameLeaderboard(gameId: MiniGameId): MiniGameScoreEntry[] {
    const bucket = this.miniGameScores[gameId];
    if (!bucket) return [];
    return Array.from(bucket.values())
      .sort((a, b) => {
        if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
        return a.updatedAt - b.updatedAt;
      })
      .slice(0, 8);
  }

  public getAllMiniGameLeaderboards(): MiniGameLeaderboards {
    return {
      flappy: this.getMiniGameLeaderboard('flappy'),
      aim: this.getMiniGameLeaderboard('aim'),
      dodge: this.getMiniGameLeaderboard('dodge'),
      tetris: this.getMiniGameLeaderboard('tetris'),
      roulette: this.getMiniGameLeaderboard('roulette'),
    };
  }

  public getRouletteState(): RouletteState {
    return this.rouletteLoop.getState();
  }

  public tickRoulette(now = Date.now()): boolean {
    return this.rouletteLoop.tick(now);
  }

  public placeRouletteBet(playerId: string, betKey: string, amount: number): boolean {
    const player = this.players.find((p) => p.id === playerId && p.connected);
    if (!player) return false;
    return this.rouletteLoop.placeBet(player.id, player.pseudo, betKey, amount);
  }

  public clearPlayerRouletteBets(playerId: string): number {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return 0;
    return this.rouletteLoop.clearPlayerBets(player.id);
  }

  // --- Blackjack Multijoueur ---
  public getBlackjackState(): BlackjackState {
    return this.blackjackLoop.getState();
  }

  public tickBlackjack(now = Date.now()): boolean {
    return this.blackjackLoop.tick(now);
  }

  public placeBlackjackBet(playerId: string, amount: number): boolean {
    const player = this.players.find((p) => p.id === playerId && p.connected);
    if (!player) return false;
    return this.blackjackLoop.placeBet(player.id, player.pseudo, amount);
  }

  public clearBlackjackBet(playerId: string): number {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return 0;
    return this.blackjackLoop.clearBet(player.id);
  }

  public startBlackjackNow(playerId: string): boolean {
    const player = this.players.find((p) => p.id === playerId && p.connected);
    if (!player) return false;
    return this.blackjackLoop.startNow(player.id);
  }

  public blackjackAction(playerId: string, action: BlackjackActionKind): boolean {
    const player = this.players.find((p) => p.id === playerId && p.connected);
    if (!player) return false;
    return this.blackjackLoop.performAction(player.id, action);
  }

  private syncBlackjackRoster(): void {
    const active = this.players
      .filter((p) => p.connected)
      .map((p) => ({ id: p.id, pseudo: p.pseudo }));
    this.blackjackLoop.syncActivePlayers(active);
  }

  // --- Sondages en direct avec file d'attente (max 60 s) ---
  public getPollState(): PollState {
    return {
      activePoll: this.activePoll
        ? {
            ...this.activePoll,
            options: this.activePoll.options.map((o) => ({
              ...o,
              voterIds: [...o.voterIds],
            })),
          }
        : null,
      queueCount: this.pollQueue.length,
      queuedQuestions: this.pollQueue.map((q) => q.question),
    };
  }

  public createPoll(
    authorId: string,
    rawQuestion: string,
    rawOptions: string[],
    rawDurationSec: number,
    imageDataUrl?: string,
    queueIfBusy = false
  ): { ok: boolean; reason?: string; queued?: boolean } {
    const author = this.players.find((p) => p.id === authorId && p.connected);
    if (!author) {
      return { ok: false, reason: 'Joueur non reconnu ou déconnecté.' };
    }

    const question = rawQuestion.trim().replace(/\s+/g, ' ').slice(0, 120);
    if (question.length < 2) {
      return { ok: false, reason: 'La question doit contenir au moins 2 caractères.' };
    }

    const cleanOptions = rawOptions
      .map((o) => o.trim().replace(/\s+/g, ' ').slice(0, 48))
      .filter((o) => o.length > 0)
      .slice(0, 4);

    if (cleanOptions.length < 2) {
      return { ok: false, reason: 'Ajoutez au moins 2 choix.' };
    }

    const cleanImageUrl =
      typeof imageDataUrl === 'string' && imageDataUrl.trim().length > 0
        ? imageDataUrl
        : undefined;

    if (
      cleanImageUrl !== undefined &&
      (!cleanImageUrl.startsWith('data:image/') || cleanImageUrl.length > 180 * 1024)
    ) {
      return { ok: false, reason: "Format ou poids d'image invalide." };
    }

    // Durée strictement bornée à 60 secondes max
    const durationSec = Math.max(
      10,
      Math.min(60, Math.round(Number.isFinite(rawDurationSec) ? rawDurationSec : 45))
    );
    const now = Date.now();
    const item: PollItem = {
      id: `poll_${now}_${Math.random().toString(36).slice(2, 7)}`,
      question,
      imageDataUrl: cleanImageUrl,
      options: cleanOptions.map((text, idx) => ({
        id: `opt_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        text,
        voterIds: [],
      })),
      authorId: author.id,
      authorPseudo: author.pseudo,
      durationSec,
      createdAt: now,
      endsAt: null,
      status: 'ACTIVE',
    };

    if (!this.activePoll) {
      item.endsAt = now + durationSec * 1000;
      this.activePoll = item;
      return { ok: true, queued: false };
    }

    if (!queueIfBusy) {
      return {
        ok: false,
        reason: 'Un sondage est déjà en cours — mettez-le en file d’attente !',
      };
    }

    if (this.pollQueue.length >= 6) {
      return { ok: false, reason: "La file d'attente de sondages est pleine (max 6)." };
    }

    this.pollQueue.push(item);
    return { ok: true, queued: true };
  }

  public votePoll(playerId: string, pollId: string, optionId: string): boolean {
    if (!this.activePoll || this.activePoll.status !== 'ACTIVE') return false;
    if (this.activePoll.id !== pollId) return false;
    if (this.activePoll.endsAt !== null && Date.now() >= this.activePoll.endsAt) return false;

    const voter = this.players.find((p) => p.id === playerId && p.connected);
    if (!voter) return false;

    const targetOpt = this.activePoll.options.find((o) => o.id === optionId);
    if (!targetOpt) return false;

    let changed = false;
    for (const opt of this.activePoll.options) {
      const idx = opt.voterIds.indexOf(playerId);
      if (opt.id === optionId) {
        if (idx === -1) {
          opt.voterIds.push(playerId);
          changed = true;
        }
      } else if (idx !== -1) {
        opt.voterIds.splice(idx, 1);
        changed = true;
      }
    }
    return changed;
  }

  public tickPolls(now = Date.now()): boolean {
    if (!this.activePoll || this.activePoll.endsAt === null) {
      if (!this.activePoll && this.pollQueue.length > 0) {
        const next = this.pollQueue.shift()!;
        next.status = 'ACTIVE';
        next.endsAt = now + next.durationSec * 1000;
        this.activePoll = next;
        return true;
      }
      return false;
    }

    if (now < this.activePoll.endsAt) {
      return false;
    }

    if (this.activePoll.status === 'ACTIVE') {
      // Affiche les résultats pendant 6 s (ou 2 s s'il y a déjà un sondage en attente)
      this.activePoll.status = 'RESULT';
      this.activePoll.endsAt = now + (this.pollQueue.length > 0 ? 3_500 : 6_000);
      return true;
    }

    // Fin d'affichage résultat -> lance le prochain en file s'il y en a un
    if (this.pollQueue.length > 0) {
      const next = this.pollQueue.shift()!;
      next.status = 'ACTIVE';
      next.endsAt = now + next.durationSec * 1000;
      this.activePoll = next;
    } else {
      this.activePoll = null;
    }
    return true;
  }

  public recordMiniGameScore(
    playerId: string,
    gameId: MiniGameId,
    rawScore: number
  ): MiniGameScoreEntry[] | null {
    if (!VALID_MINI_GAMES.has(gameId)) return null;
    if (!Number.isFinite(rawScore)) return null;
    const score = Math.floor(Math.max(0, Math.min(999999, rawScore)));
    if (score <= 0) return null;

    const player = this.players.find((p) => p.id === playerId);
    if (!player) return null;

    const bucket = this.miniGameScores[gameId];
    const existing = bucket.get(playerId);
    if (existing && score <= existing.bestScore) {
      return null;
    }

    bucket.set(playerId, {
      playerId: player.id,
      pseudo: player.pseudo,
      bestScore: score,
      updatedAt: Date.now(),
    });

    return this.getMiniGameLeaderboard(gameId);
  }

  public getConnectedClients(): Array<{ playerId: string; connectionId: string }> {
    return this.players
      .filter((p) => p.connected && !p.isHost && p.connectionId !== null)
      .map((p) => ({ playerId: p.id, connectionId: p.connectionId as string }));
  }

  public isAllConnectedPlayersResolved(): boolean {
    if (this.phase !== 'PLAYING') return false;
    const connected = this.players.filter((p) => p.connected);
    return connected.length >= 2 && connected.every((p) => p.status !== 'guessing');
  }

  public handleJoinRequest(
    connectionId: string,
    playerId: string,
    rawPseudo: string
  ):
    | { accepted: true; playerId: string; pseudo: string }
    | { accepted: false; reason: string } {
    const cleanPseudo = this.normalizePseudo(rawPseudo);
    if (cleanPseudo.length < 2 || cleanPseudo.length > 20) {
      return {
        accepted: false,
        reason: 'Le pseudo doit contenir entre 2 et 20 caractères.',
      };
    }

    // Reconnexion d'un joueur existant dans la partie (ex: rafraîchissement accidentel)
    const existing = this.players.find((p) => p.id === playerId);
    if (existing) {
      existing.connectionId = connectionId;
      existing.connected = true;
      this.syncBlackjackRoster();
      this.emitEvent('INFO', `${existing.pseudo} est de retour dans la salle.`);
      this.reconcileAfterRosterChange();
      return { accepted: true, playerId: existing.id, pseudo: existing.pseudo };
    }

    if (this.phase !== 'LOBBY') {
      return {
        accepted: false,
        reason: 'Une manche est déjà en cours dans cette salle. Attendez la prochaine manche !',
      };
    }

    if (this.players.filter((p) => p.connected).length >= MAX_PLAYERS) {
      return {
        accepted: false,
        reason: `La salle est complète (maximum ${MAX_PLAYERS} joueurs).`,
      };
    }

    const uniquePseudo = this.deduplicatePseudo(cleanPseudo);
    this.players.push({
      id: playerId,
      connectionId,
      pseudo: uniquePseudo,
      isHost: false,
      connected: true,
      avatarColor: this.nextAvatarColor(),
      status: 'guessing',
      foundRank: null,
      foundVotes: new Set<string>(),
    });

    this.syncBlackjackRoster();
    this.emitEvent('INFO', `${uniquePseudo} a rejoint le salon.`);
    return { accepted: true, playerId, pseudo: uniquePseudo };
  }

  public handlePlayerDisconnected(connectionId: string): boolean {
    const player = this.players.find((p) => p.connectionId === connectionId);
    if (!player || !player.connected) return false;

    if (this.phase === 'LOBBY') {
      this.players = this.players.filter((p) => p.id !== player.id);
      this.syncBlackjackRoster();
      this.emitEvent('PLAYER_LEFT', `${player.pseudo} a quitté le salon.`);
      return true;
    }

    player.connected = false;
    player.connectionId = null;
    this.syncBlackjackRoster();
    this.emitEvent('PLAYER_LEFT', `${player.pseudo} s'est déconnecté(e).`, player.id);

    this.reconcileAfterRosterChange();
    return true;
  }

  public startGameFromLobby(): { ok: boolean; reason?: string } {
    if (this.phase !== 'LOBBY') {
      return { ok: false, reason: 'La partie a déjà démarré.' };
    }
    const connected = this.players.filter((p) => p.connected);
    if (connected.length < 2) {
      return { ok: false, reason: 'Il faut au moins 2 joueurs connectés pour démarrer.' };
    }

    this.roundNumber = 1;
    this.beginSubmissionPhase();
    return { ok: true };
  }

  public startNewRound(): { ok: boolean; reason?: string } {
    // Nettoie les joueurs absents avant de relancer une manche
    this.players = this.players.filter((p) => p.connected || p.isHost);
    this.syncBlackjackRoster();
    const connected = this.players.filter((p) => p.connected);
    if (connected.length < 2) {
      this.phase = 'LOBBY';
      this.emitEvent('INFO', 'En attente d’au moins 2 joueurs dans le salon.');
      return { ok: false, reason: 'Il faut au moins 2 joueurs connectés pour rejouer.' };
    }

    this.roundNumber += 1;
    this.beginSubmissionPhase();
    return { ok: true };
  }

  public submitProposal(
    proposerId: string,
    targetPlayerId: string,
    imageDataUrl: string,
    label?: string
  ): { accepted: boolean; reason?: string; completedTarget?: boolean } {
    if (this.phase !== 'SUBMISSION') {
      return { accepted: false, reason: "La phase d'attribution n'est plus active." };
    }

    if (this.submissionStage !== 'PROPOSING') {
      return { accepted: false, reason: 'Le vote sur les propositions est déjà en cours.' };
    }

    const currentTargetId = this.getCurrentTargetId();
    if (!currentTargetId || targetPlayerId !== currentTargetId) {
      return { accepted: false, reason: 'Le tour de ce joueur est déjà terminé.' };
    }

    if (proposerId === targetPlayerId) {
      return { accepted: false, reason: 'Impossible de proposer une carte pour soi-même.' };
    }

    const proposer = this.players.find((p) => p.id === proposerId && p.connected);
    if (!proposer) {
      return { accepted: false, reason: 'Joueur non reconnu ou déconnecté.' };
    }

    if (
      typeof imageDataUrl !== 'string' ||
      !imageDataUrl.startsWith('data:image/') ||
      imageDataUrl.length > 180 * 1024
    ) {
      return {
        accepted: false,
        reason: "Format ou taille d'image invalide après compression.",
      };
    }

    const cleanLabel = label?.trim().slice(0, 60) || undefined;

    this.proposalsPool.set(proposerId, {
      proposerId,
      proposerPseudo: proposer.pseudo,
      imageDataUrl,
      label: cleanLabel,
    });

    const completedTarget = this.maybeStartVoteOrAssignForCurrentTarget();
    return { accepted: true, completedTarget };
  }

  public getVotingEndsAt(): number | null {
    if (this.phase !== 'SUBMISSION' || this.submissionStage !== 'VOTING') {
      return null;
    }
    return this.votingEndsAt;
  }

  public hasAllVotersVoted(): boolean {
    if (this.phase !== 'SUBMISSION' || this.submissionStage !== 'VOTING') {
      return false;
    }
    const targetId = this.getCurrentTargetId();
    if (!targetId) return false;
    const voters = this.players.filter((p) => p.connected && p.id !== targetId);
    return voters.length > 0 && voters.every((v) => this.proposalVotes.has(v.id));
  }

  public voteProposal(
    voterId: string,
    targetPlayerId: string,
    candidateId: string
  ): { changed: boolean; allVoted: boolean } {
    if (this.phase !== 'SUBMISSION' || this.submissionStage !== 'VOTING') {
      return { changed: false, allVoted: false };
    }

    const currentTargetId = this.getCurrentTargetId();
    if (!currentTargetId || currentTargetId !== targetPlayerId || voterId === currentTargetId) {
      return { changed: false, allVoted: false };
    }

    const voter = this.players.find((p) => p.id === voterId && p.connected);
    if (!voter) {
      return { changed: false, allVoted: false };
    }

    const candidateExists = this.votingCandidates.some((c) => c.candidateId === candidateId);
    if (!candidateExists) {
      return { changed: false, allVoted: false };
    }

    const prevVote = this.proposalVotes.get(voterId);
    if (prevVote === candidateId) {
      return { changed: false, allVoted: this.hasAllVotersVoted() };
    }

    this.proposalVotes.set(voterId, candidateId);
    return { changed: true, allVoted: this.hasAllVotersVoted() };
  }

  public finalizeProposalVote(force = false): boolean {
    if (this.phase !== 'SUBMISSION' || this.submissionStage !== 'VOTING') {
      return false;
    }
    if (!force && (this.votingEndsAt === null || Date.now() < this.votingEndsAt)) {
      return false;
    }

    const targetId = this.getCurrentTargetId();
    if (!targetId || this.votingCandidates.length === 0) {
      this.resetSubmissionVotingState();
      this.proposalsPool.clear();
      this.advanceToNextTargetOrPlaying();
      return true;
    }

    const targetPlayer = this.players.find((p) => p.id === targetId);
    const counts = this.computeVoteCounts(targetId);
    let maxVotes = 0;
    for (const c of this.votingCandidates) {
      const count = counts.get(c.candidateId) ?? 0;
      if (count > maxVotes) {
        maxVotes = count;
      }
    }

    // S'il n'y a aucun vote ou plusieurs images à égalité en tête, tirage au sort 100 % aléatoire
    const contenders =
      maxVotes === 0
        ? this.votingCandidates
        : this.votingCandidates.filter((c) => (counts.get(c.candidateId) ?? 0) === maxVotes);

    const winner =
      contenders.length === 1
        ? contenders[0]
        : contenders[getCryptoRandomInt(contenders.length)];

    this.secretAssignments.set(targetId, {
      imageDataUrl: winner.proposal.imageDataUrl,
      label: winner.proposal.label,
      proposedByPlayerId: winner.proposal.proposerId,
      proposedByPseudo: winner.proposal.proposerPseudo,
    });

    if (targetPlayer) {
      if (maxVotes > 0 && contenders.length === 1) {
        this.emitEvent(
          'INFO',
          `Carte de ${targetPlayer.pseudo} élue au vote (${maxVotes} voix) !`
        );
      } else {
        this.emitEvent(
          'INFO',
          maxVotes === 0
            ? `Aucun vote pour ${targetPlayer.pseudo} — tirage au sort aléatoire effectué !`
            : `Égalité pour ${targetPlayer.pseudo} — tirage au sort aléatoire effectué !`
        );
      }
    }

    this.resetSubmissionVotingState();
    this.proposalsPool.clear();
    this.advanceToNextTargetOrPlaying();
    return true;
  }

  public toggleFoundVote(voterId: string, targetPlayerId: string): boolean {
    if (this.phase !== 'PLAYING') return false;
    if (voterId === targetPlayerId) return false;

    const voter = this.players.find((p) => p.id === voterId && p.connected);
    const target = this.players.find((p) => p.id === targetPlayerId && p.connected);
    if (!voter || !target || target.status !== 'guessing') return false;

    if (target.foundVotes.has(voterId)) {
      target.foundVotes.delete(voterId);
    } else {
      target.foundVotes.add(voterId);
    }

    this.evaluateVotesAndProgress();
    return true;
  }

  public surrenderCard(playerId: string): boolean {
    if (this.phase !== 'PLAYING') return false;
    if (!this.canPlayerSurrender(playerId)) return false;

    const player = this.players.find((p) => p.id === playerId && p.connected);
    if (!player) return false;

    player.status = 'surrendered';
    player.foundRank = null;
    this.emitEvent('PLAYER_SURRENDERED', `${player.pseudo} a révélé sa carte !`, player.id);
    return true;
  }

  public endRoundToResults(): boolean {
    if (this.phase !== 'PLAYING') return false;
    if (!this.canHostEndRound()) return false;

    this.phase = 'RESULTS';
    this.emitEvent('INFO', 'Manche terminée ! Découvrez qui a proposé chaque carte.');
    return true;
  }

  /**
   * Construit l'état strictement filtré pour un joueur donné (`viewerId`).
   * Garantit zéro fuite de la propre carte du destinataire tant qu'elle n'est pas révélée.
   */
  public buildSanitizedStateForPlayer(viewerId: string): SanitizedGameState {
    const connectedIds = new Set(this.players.filter((p) => p.connected).map((p) => p.id));

    const publicPlayers: PublicPlayerView[] = this.players.map((p) => {
      const validVotes = Array.from(p.foundVotes).filter(
        (vid) => vid !== p.id && connectedIds.has(vid)
      );
      const requiredVotes = Math.max(
        0,
        this.players.filter((other) => other.connected && other.id !== p.id).length
      );
      const secret = this.secretAssignments.get(p.id);

      let visibleCard: VisibleCard | null = null;
      if (secret) {
        if (this.phase === 'RESULTS') {
          visibleCard = {
            imageDataUrl: secret.imageDataUrl,
            label: secret.label,
            proposedByPseudo: secret.proposedByPseudo,
          };
        } else if (this.phase === 'PLAYING') {
          const isOwnHiddenCard = p.id === viewerId && p.status === 'guessing';
          if (!isOwnHiddenCard) {
            visibleCard = {
              imageDataUrl: secret.imageDataUrl,
              label: secret.label,
            };
          }
        }
      }

      return {
        id: p.id,
        pseudo: p.pseudo,
        isHost: p.isHost,
        connected: p.connected,
        avatarColor: p.avatarColor,
        status: p.status,
        foundRank: p.foundRank,
        foundVotes: validVotes,
        requiredVotes,
        hasAssignedCard: Boolean(secret),
        card: visibleCard,
      };
    });

    return {
      roomCode: this.roomCode,
      phase: this.phase,
      roundNumber: this.roundNumber,
      viewerId,
      hostId: this.hostPlayerId,
      players: publicPlayers,
      submission: this.buildSubmissionView(viewerId),
      canViewerSurrender: this.canPlayerSurrender(viewerId),
      canHostEndRound: this.canHostEndRound(),
      lastEvent: this.lastEvent,
    };
  }

  /**
   * Construit un instantané complet pour la supervision Administrateur (inclut toutes les cartes).
   * N'est jamais envoyé aux joueurs ni utilisé par `buildSanitizedStateForPlayer`.
   */
  public buildAdminSnapshot(): AdminRoomSnapshot {
    const connectedIds = new Set(this.players.filter((p) => p.connected).map((p) => p.id));
    const hostPseudo =
      this.players.find((p) => p.id === this.hostPlayerId)?.pseudo ?? 'Hôte';

    const adminPlayers: AdminPlayerSnapshot[] = this.players.map((p) => {
      const validVotes = Array.from(p.foundVotes).filter(
        (vid) => vid !== p.id && connectedIds.has(vid)
      );
      const requiredVotes = Math.max(
        0,
        this.players.filter((other) => other.connected && other.id !== p.id).length
      );
      const secret = this.secretAssignments.get(p.id);

      return {
        id: p.id,
        pseudo: p.pseudo,
        isHost: p.isHost,
        connected: p.connected,
        avatarColor: p.avatarColor,
        status: p.status,
        foundRank: p.foundRank,
        voteCount: validVotes.length,
        requiredVotes,
        card: secret
          ? {
              imageDataUrl: secret.imageDataUrl,
              label: secret.label,
              proposedByPseudo: secret.proposedByPseudo,
            }
          : null,
      };
    });

    const sub = this.buildSubmissionView(this.hostPlayerId);

    return {
      roomCode: this.roomCode,
      phase: this.phase,
      roundNumber: this.roundNumber,
      hostPseudo,
      updatedAt: Date.now(),
      players: adminPlayers,
      submissionTargetPseudo: sub?.targetPseudo,
      submissionProgress: sub
        ? sub.stage === 'VOTING'
          ? `Joueur ${sub.currentTargetNumber}/${sub.totalTargets} (Vote ${sub.votedCount}/${sub.totalVoters})`
          : `Joueur ${sub.currentTargetNumber}/${sub.totalTargets} (${sub.submittedCount}/${sub.requiredCount} propositions)`
        : undefined,
    };
  }

  private beginSubmissionPhase(): void {
    this.players = this.players.filter((p) => p.connected || p.isHost);
    for (const p of this.players) {
      p.status = 'guessing';
      p.foundRank = null;
      p.foundVotes.clear();
    }

    this.assignmentOrder = this.players.filter((p) => p.connected).map((p) => p.id);
    this.currentTargetIndex = 0;
    this.proposalsPool.clear();
    this.resetSubmissionVotingState();
    this.secretAssignments.clear();
    this.rankCounter = 0;
    this.phase = 'SUBMISSION';

    this.emitEvent(
      'ROUND_STARTED',
      this.roundNumber === 1
        ? 'La partie commence ! Choisissez les cartes secrètes.'
        : `Manche ${this.roundNumber} lancée ! Choisissez les nouvelles cartes.`
    );
  }

  private getCurrentTargetId(): string | null {
    if (this.phase !== 'SUBMISSION') return null;
    return this.assignmentOrder[this.currentTargetIndex] ?? null;
  }

  private buildSubmissionView(viewerId: string): SubmissionProgressView | null {
    if (this.phase !== 'SUBMISSION') return null;
    const targetId = this.getCurrentTargetId();
    if (!targetId) return null;

    const targetPlayer = this.players.find((p) => p.id === targetId);
    if (!targetPlayer) return null;

    const activeTargets = this.assignmentOrder.filter((id) =>
      this.players.some((p) => p.id === id && p.connected)
    );
    const currentStep = Math.max(1, activeTargets.indexOf(targetId) + 1);
    const proposers = this.players.filter((p) => p.connected && p.id !== targetId);
    const submittedCount = proposers.filter((p) => this.proposalsPool.has(p.id)).length;

    const isVoting = this.submissionStage === 'VOTING';
    const isTarget = viewerId === targetId;
    const voteCounts = isVoting ? this.computeVoteCounts(targetId) : new Map<string, number>();

    let votedCount = 0;
    if (isVoting) {
      for (const p of proposers) {
        const vote = this.proposalVotes.get(p.id);
        if (vote && this.votingCandidates.some((c) => c.candidateId === vote)) {
          votedCount += 1;
        }
      }
    }

    // Zéro fuite : le joueur ciblé ne reçoit JAMAIS les images candidates pendant le vote
    let votingCandidates: ProposalVoteCandidateView[] | null = null;
    if (isVoting && !isTarget) {
      votingCandidates = this.votingCandidates.map((c) => ({
        candidateId: c.candidateId,
        imageDataUrl: c.proposal.imageDataUrl,
        label: c.proposal.label,
        voteCount: voteCounts.get(c.candidateId) ?? 0,
        isOwnProposal: c.proposal.proposerId === viewerId,
      }));
    }

    return {
      targetPlayerId: targetId,
      targetPseudo: targetPlayer.pseudo,
      currentTargetNumber: currentStep,
      totalTargets: Math.max(1, activeTargets.length),
      submittedCount,
      requiredCount: proposers.length,
      hasViewerSubmitted: viewerId !== targetId && this.proposalsPool.has(viewerId),
      stage: this.submissionStage,
      votingEndsAt: isVoting ? this.votingEndsAt : null,
      votingDurationSec: Math.round(PROPOSAL_VOTING_DURATION_MS / 1000),
      votedCount,
      totalVoters: proposers.length,
      viewerVotedCandidateId:
        isVoting && !isTarget ? (this.proposalVotes.get(viewerId) ?? null) : null,
      votingCandidates,
    };
  }

  private maybeStartVoteOrAssignForCurrentTarget(): boolean {
    if (this.submissionStage !== 'PROPOSING') return false;

    const targetId = this.getCurrentTargetId();
    if (!targetId) return false;

    const proposers = this.players.filter((p) => p.connected && p.id !== targetId);
    if (proposers.length === 0) return false;

    const allSubmitted = proposers.every((p) => this.proposalsPool.has(p.id));
    if (!allSubmitted) return false;

    const pool = proposers.map((p) => this.proposalsPool.get(p.id)!);

    // À 2 joueurs (1 seule proposition), attribution directe sans étape de vote inutile
    if (pool.length === 1) {
      const chosen = pool[0];
      this.secretAssignments.set(targetId, {
        imageDataUrl: chosen.imageDataUrl,
        label: chosen.label,
        proposedByPlayerId: chosen.proposerId,
        proposedByPseudo: chosen.proposerPseudo,
      });
      this.proposalsPool.clear();
      this.advanceToNextTargetOrPlaying();
      return true;
    }

    // À 3+ joueurs (2+ propositions) : mélange cryptographique puis vote de 30 secondes
    const shuffled = shuffleCrypto(pool);
    const now = Date.now();
    this.votingCandidates = shuffled.map((proposal, idx) => ({
      candidateId: `cand_${now}_${idx}_${getCryptoRandomInt(100000)}`,
      proposal,
    }));
    this.proposalVotes.clear();
    this.submissionStage = 'VOTING';
    this.votingEndsAt = now + PROPOSAL_VOTING_DURATION_MS;

    const targetPseudo = this.players.find((p) => p.id === targetId)?.pseudo ?? 'le joueur';
    this.emitEvent(
      'INFO',
      `Propositions prêtes pour ${targetPseudo} — vote ouvert pendant 30 s !`
    );
    return true;
  }

  private computeVoteCounts(targetId: string): Map<string, number> {
    const counts = new Map<string, number>();
    const validVoterIds = new Set(
      this.players.filter((p) => p.connected && p.id !== targetId).map((p) => p.id)
    );
    const validCandidateIds = new Set(this.votingCandidates.map((c) => c.candidateId));

    for (const [voterId, candidateId] of this.proposalVotes.entries()) {
      if (!validVoterIds.has(voterId) || !validCandidateIds.has(candidateId)) continue;
      counts.set(candidateId, (counts.get(candidateId) ?? 0) + 1);
    }
    return counts;
  }

  private resetSubmissionVotingState(): void {
    this.submissionStage = 'PROPOSING';
    this.votingCandidates = [];
    this.proposalVotes.clear();
    this.votingEndsAt = null;
  }

  private advanceToNextTargetOrPlaying(): void {
    this.currentTargetIndex += 1;

    while (this.currentTargetIndex < this.assignmentOrder.length) {
      const candidateId = this.assignmentOrder[this.currentTargetIndex];
      const player = this.players.find((p) => p.id === candidateId && p.connected);
      if (player && !this.secretAssignments.has(candidateId)) {
        return;
      }
      this.currentTargetIndex += 1;
    }

    // Tous les joueurs connectés ont reçu une carte secrète
    this.phase = 'PLAYING';
    this.emitEvent(
      'ROUND_STARTED',
      'Toutes les cartes sont attribuées ! Posez vos questions pour deviner qui vous êtes.'
    );
  }

  private evaluateVotesAndProgress(): void {
    if (this.phase !== 'PLAYING') return;

    const connected = this.players.filter((p) => p.connected);
    const connectedIds = new Set(connected.map((p) => p.id));

    for (const p of connected) {
      if (p.status !== 'guessing') continue;

      for (const voterId of Array.from(p.foundVotes)) {
        if (voterId === p.id || !connectedIds.has(voterId)) {
          p.foundVotes.delete(voterId);
        }
      }

      const requiredVotes = connected.filter((other) => other.id !== p.id).length;
      if (requiredVotes >= 1 && p.foundVotes.size >= requiredVotes) {
        p.status = 'found';
        this.rankCounter += 1;
        p.foundRank = this.rankCounter;
        this.emitEvent(
          'CARD_FOUND',
          `${p.pseudo} a trouvé sa carte ! (${formatOrdinalFr(p.foundRank)})`,
          p.id,
          p.foundRank
        );
      }
    }
  }

  private reconcileAfterRosterChange(): void {
    const connected = this.players.filter((p) => p.connected);

    if (this.phase === 'SUBMISSION') {
      if (connected.length < 2) {
        this.phase = 'LOBBY';
        this.proposalsPool.clear();
        this.resetSubmissionVotingState();
        this.secretAssignments.clear();
        this.emitEvent(
          'INFO',
          'Moins de 2 joueurs actifs : retour automatique au salon.'
        );
        return;
      }

      const currentTargetId = this.getCurrentTargetId();
      const targetStillConnected =
        currentTargetId && connected.some((p) => p.id === currentTargetId);

      if (!targetStillConnected) {
        this.proposalsPool.clear();
        this.resetSubmissionVotingState();
        this.advanceToNextTargetOrPlaying();
      } else if (this.submissionStage === 'PROPOSING') {
        this.maybeStartVoteOrAssignForCurrentTarget();
      } else {
        // Nettoie le vote d'un joueur déconnecté et finalise si les votes restants sont tous là
        for (const voterId of Array.from(this.proposalVotes.keys())) {
          if (!connected.some((p) => p.id === voterId && p.id !== currentTargetId)) {
            this.proposalVotes.delete(voterId);
          }
        }
        if (this.hasAllVotersVoted()) {
          this.finalizeProposalVote(true);
        }
      }
      return;
    }

    if (this.phase === 'PLAYING') {
      if (connected.length < 2) {
        this.phase = 'RESULTS';
        this.emitEvent(
          'INFO',
          'Il ne reste plus assez de joueurs actifs : affichage du récapitulatif.'
        );
        return;
      }
      this.evaluateVotesAndProgress();
    }
  }

  private canPlayerSurrender(playerId: string): boolean {
    if (this.phase !== 'PLAYING') return false;
    const connected = this.players.filter((p) => p.connected);
    const stillGuessing = connected.filter((p) => p.status === 'guessing');
    const alreadyResolved = connected.filter((p) => p.status !== 'guessing');
    return (
      stillGuessing.length === 1 &&
      stillGuessing[0].id === playerId &&
      alreadyResolved.length >= 1
    );
  }

  private canHostEndRound(): boolean {
    if (this.phase !== 'PLAYING') return false;
    const connected = this.players.filter((p) => p.connected);
    const stillGuessing = connected.filter((p) => p.status === 'guessing');
    return stillGuessing.length <= 1;
  }

  private emitEvent(
    type: AnnouncementEvent['type'],
    message: string,
    playerId?: string,
    rank?: number
  ): void {
    this.lastEvent = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type,
      message,
      playerId,
      rank,
      timestamp: Date.now(),
    };
  }

  private normalizePseudo(raw: string): string {
    return raw.trim().replace(/\s+/g, ' ').slice(0, 20);
  }

  private deduplicatePseudo(basePseudo: string): string {
    const existingLower = new Set(this.players.map((p) => p.pseudo.toLowerCase()));
    if (!existingLower.has(basePseudo.toLowerCase())) {
      return basePseudo;
    }

    let suffix = 2;
    while (suffix < 100) {
      const tag = ` #${suffix}`;
      const truncatedBase = basePseudo.slice(0, 20 - tag.length).trim();
      const candidate = `${truncatedBase}${tag}`;
      if (!existingLower.has(candidate.toLowerCase())) {
        return candidate;
      }
      suffix += 1;
    }
    return `${basePseudo.slice(0, 15)} #${Date.now() % 1000}`;
  }

  private nextAvatarColor(): string {
    const color = AVATAR_PALETTE[this.colorIndex % AVATAR_PALETTE.length];
    this.colorIndex += 1;
    return color;
  }
}
