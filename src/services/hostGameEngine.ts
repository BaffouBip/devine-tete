import type {
  AdminPlayerSnapshot,
  AdminRoomSnapshot,
  AnnouncementEvent,
  ChatMessage,
  FloatingReaction,
  GamePhase,
  MiniGameId,
  MiniGameLeaderboards,
  MiniGameScoreEntry,
  PlayerRoundStatus,
  PublicPlayerView,
  SanitizedGameState,
  SecretAssignedCard,
  SubmissionProgressView,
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
const ALLOWED_REACTION_EMOJIS = new Set(['🔥', '❄️', '😂', '💀', '🤯', '👏']);
const VALID_MINI_GAMES = new Set<MiniGameId>(['flappy', 'aim', 'dodge', 'tetris']);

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

export function formatOrdinalFr(rank: number): string {
  return rank === 1 ? '1er' : `${rank}ème`;
}

function getCryptoRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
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
  private proposalsPool = new Map<string, PendingProposal>();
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
  };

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

  public addChatMessage(senderId: string, rawText: string): ChatMessage | null {
    const cleanText = rawText.trim().replace(/\s+/g, ' ').slice(0, 250);
    if (!cleanText) return null;

    const sender = this.players.find((p) => p.id === senderId && p.connected);
    if (!sender) return null;

    const msg: ChatMessage = {
      id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      senderId: sender.id,
      senderPseudo: sender.pseudo,
      avatarColor: sender.avatarColor,
      text: cleanText,
      timestamp: Date.now(),
    };

    this.chatHistory.push(msg);
    if (this.chatHistory.length > 80) {
      this.chatHistory = this.chatHistory.slice(-80);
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
    };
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

    this.emitEvent('INFO', `${uniquePseudo} a rejoint le salon.`);
    return { accepted: true, playerId, pseudo: uniquePseudo };
  }

  public handlePlayerDisconnected(connectionId: string): boolean {
    const player = this.players.find((p) => p.connectionId === connectionId);
    if (!player || !player.connected) return false;

    if (this.phase === 'LOBBY') {
      this.players = this.players.filter((p) => p.id !== player.id);
      this.emitEvent('PLAYER_LEFT', `${player.pseudo} a quitté le salon.`);
      return true;
    }

    player.connected = false;
    player.connectionId = null;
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

    const completedTarget = this.maybeDrawForCurrentTarget();
    return { accepted: true, completedTarget };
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
        ? `Joueur ${sub.currentTargetNumber}/${sub.totalTargets} (${sub.submittedCount}/${sub.requiredCount} propositions)`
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

    return {
      targetPlayerId: targetId,
      targetPseudo: targetPlayer.pseudo,
      currentTargetNumber: currentStep,
      totalTargets: Math.max(1, activeTargets.length),
      submittedCount,
      requiredCount: proposers.length,
      hasViewerSubmitted: viewerId !== targetId && this.proposalsPool.has(viewerId),
    };
  }

  private maybeDrawForCurrentTarget(): boolean {
    const targetId = this.getCurrentTargetId();
    if (!targetId) return false;

    const proposers = this.players.filter((p) => p.connected && p.id !== targetId);
    if (proposers.length === 0) return false;

    const allSubmitted = proposers.every((p) => this.proposalsPool.has(p.id));
    if (!allSubmitted) return false;

    const pool = proposers.map((p) => this.proposalsPool.get(p.id)!);
    const chosen = pool[getCryptoRandomInt(pool.length)];

    this.secretAssignments.set(targetId, {
      imageDataUrl: chosen.imageDataUrl,
      label: chosen.label,
      proposedByPlayerId: chosen.proposerId,
      proposedByPseudo: chosen.proposerPseudo,
    });

    // Efface immédiatement toutes les propositions non retenues
    this.proposalsPool.clear();
    this.advanceToNextTargetOrPlaying();
    return true;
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
        this.advanceToNextTargetOrPlaying();
      } else {
        this.maybeDrawForCurrentTarget();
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
