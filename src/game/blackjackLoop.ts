import type {
  BlackjackActionKind,
  BlackjackPhase,
  BlackjackSeat,
  BlackjackState,
  CardSuit,
  PlayingCard,
} from '../types/game';
import { ROULETTE_CHIPS } from './rouletteRules';

export const BJ_BETTING_MS = 15_000;
export const BJ_TURN_MS = 16_000;
export const BJ_DEALER_MS = 2_000;
export const BJ_RESULT_MS = 5_000;

const VALID_CHIP_SET = new Set<number>(ROULETTE_CHIPS);
const SUITS: CardSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function cryptoRandInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const range = 0x100000000;
    const limit = range - (range % maxExclusive);
    const arr = new Uint32Array(1);
    let val = 0;
    do {
      crypto.getRandomValues(arr);
      val = arr[0];
    } while (val >= limit);
    return val % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

function buildShuffledShoe(decks = 6): PlayingCard[] {
  const shoe: PlayingCard[] = [];
  for (let d = 0; d < decks; d++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        shoe.push({ rank, suit });
      }
    }
  }
  for (let i = shoe.length - 1; i > 0; i--) {
    const j = cryptoRandInt(i + 1);
    [shoe[i], shoe[j]] = [shoe[j], shoe[i]];
  }
  return shoe;
}

export function evaluateHand(cards: PlayingCard[]): {
  total: number;
  isSoft: boolean;
  isBlackjack: boolean;
  isBusted: boolean;
} {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    if (card.hidden) continue;
    if (card.rank === 'A') {
      total += 11;
      aces += 1;
    } else if (card.rank === 'K' || card.rank === 'Q' || card.rank === 'J') {
      total += 10;
    } else {
      total += Number(card.rank);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  const visibleCount = cards.filter((c) => !c.hidden).length;
  return {
    total,
    isSoft: aces > 0,
    isBlackjack: visibleCount === 2 && cards.length === 2 && total === 21,
    isBusted: total > 21,
  };
}

/**
 * Contrôleur Blackjack Multijoueur dynamique (1 à 8 places pour tous les joueurs actifs).
 * Partagé entre HostGameEngine et le mode solo hors salle.
 */
export class BlackjackLoopController {
  private roundId = 1;
  private phase: BlackjackPhase = 'BETTING';
  private phaseEndsAt: number | null = null;
  private activeTurnPlayerId: string | null = null;
  private dealerCards: PlayingCard[] = [];
  private seats: BlackjackSeat[] = [];
  private announcement: string | null = null;
  private shoe: PlayingCard[] = buildShuffledShoe();

  public syncActivePlayers(players: Array<{ id: string; pseudo: string }>): void {
    const byId = new Map(this.seats.map((s) => [s.playerId, s]));
    const nextSeats: BlackjackSeat[] = [];

    for (const p of players.slice(0, 8)) {
      const existing = byId.get(p.id);
      if (existing) {
        existing.pseudo = p.pseudo;
        nextSeats.push(existing);
      } else {
        nextSeats.push({
          playerId: p.id,
          pseudo: p.pseudo,
          bet: 0,
          cards: [],
          total: 0,
          isSoft: false,
          status: 'waiting',
          outcome: null,
          payout: 0,
          doubled: false,
        });
      }
    }

    this.seats = nextSeats;
  }

  public getState(): BlackjackState {
    const dealerEval = evaluateHand(this.dealerCards);
    return {
      roundId: this.roundId,
      phase: this.phase,
      phaseEndsAt: this.phaseEndsAt,
      activeTurnPlayerId: this.activeTurnPlayerId,
      dealerCards: this.dealerCards.map((c) => ({ ...c })),
      dealerTotal: dealerEval.total,
      seats: this.seats.map((s) => ({
        ...s,
        cards: s.cards.map((c) => ({ ...c })),
      })),
      announcement: this.announcement,
    };
  }

  public placeBet(playerId: string, pseudo: string, amount: number): boolean {
    if (this.phase !== 'BETTING') return false;
    if (!VALID_CHIP_SET.has(amount)) return false;

    let seat = this.seats.find((s) => s.playerId === playerId);
    if (!seat) {
      if (this.seats.length >= 8) return false;
      seat = {
        playerId,
        pseudo,
        bet: 0,
        cards: [],
        total: 0,
        isSoft: false,
        status: 'waiting',
        outcome: null,
        payout: 0,
        doubled: false,
      };
      this.seats.push(seat);
    }

    seat.pseudo = pseudo;
    seat.bet += amount;
    seat.status = 'betting';

    if (this.phaseEndsAt === null) {
      this.phaseEndsAt = Date.now() + BJ_BETTING_MS;
    }
    return true;
  }

  public clearBet(playerId: string): number {
    if (this.phase !== 'BETTING') return 0;
    const seat = this.seats.find((s) => s.playerId === playerId);
    if (!seat || seat.bet <= 0) return 0;

    const refunded = seat.bet;
    seat.bet = 0;
    seat.status = 'waiting';

    if (!this.seats.some((s) => s.bet > 0)) {
      this.phaseEndsAt = null;
    }
    return refunded;
  }

  public startNow(requesterId: string): boolean {
    if (this.phase !== 'BETTING') return false;
    const hasBet = this.seats.some((s) => s.bet > 0);
    if (!hasBet) return false;
    const requesterBet = this.seats.some((s) => s.playerId === requesterId && s.bet > 0);
    if (!requesterBet && this.seats.length > 1) return false;

    this.dealRound(Date.now());
    return true;
  }

  public performAction(playerId: string, action: BlackjackActionKind): boolean {
    if (this.phase !== 'PLAYER_TURNS') return false;
    if (this.activeTurnPlayerId !== playerId) return false;

    const seat = this.seats.find((s) => s.playerId === playerId);
    if (!seat || seat.status !== 'playing') return false;

    if (action === 'hit') {
      seat.cards.push(this.drawCard());
      const evalRes = evaluateHand(seat.cards);
      seat.total = evalRes.total;
      seat.isSoft = evalRes.isSoft;

      if (evalRes.isBusted) {
        seat.status = 'busted';
        this.advancePlayerTurn(Date.now());
      } else if (evalRes.total === 21) {
        seat.status = 'stood';
        this.advancePlayerTurn(Date.now());
      } else {
        this.phaseEndsAt = Date.now() + BJ_TURN_MS;
      }
      return true;
    }

    if (action === 'stand') {
      seat.status = 'stood';
      this.advancePlayerTurn(Date.now());
      return true;
    }

    if (action === 'double') {
      if (seat.cards.length !== 2 || seat.doubled) return false;
      seat.bet *= 2;
      seat.doubled = true;
      seat.cards.push(this.drawCard());
      const evalRes = evaluateHand(seat.cards);
      seat.total = evalRes.total;
      seat.isSoft = evalRes.isSoft;
      seat.status = evalRes.isBusted ? 'busted' : 'stood';
      this.advancePlayerTurn(Date.now());
      return true;
    }

    return false;
  }

  public tick(now = Date.now()): boolean {
    if (this.phaseEndsAt === null || now < this.phaseEndsAt) {
      return false;
    }

    if (this.phase === 'BETTING') {
      if (this.seats.some((s) => s.bet > 0)) {
        this.dealRound(now);
      } else {
        this.phaseEndsAt = null;
      }
      return true;
    }

    if (this.phase === 'PLAYER_TURNS') {
      const current = this.seats.find((s) => s.playerId === this.activeTurnPlayerId);
      if (current && current.status === 'playing') {
        current.status = 'stood';
      }
      this.advancePlayerTurn(now);
      return true;
    }

    if (this.phase === 'DEALER_TURN') {
      this.finishDealerAndSettle(now);
      return true;
    }

    // RESULT -> retour à BETTING
    this.roundId += 1;
    this.phase = 'BETTING';
    this.phaseEndsAt = null;
    this.activeTurnPlayerId = null;
    this.dealerCards = [];
    this.announcement = null;
    for (const seat of this.seats) {
      seat.bet = 0;
      seat.cards = [];
      seat.total = 0;
      seat.isSoft = false;
      seat.status = 'waiting';
      seat.outcome = null;
      seat.payout = 0;
      seat.doubled = false;
    }
    return true;
  }

  private drawCard(hidden = false): PlayingCard {
    if (this.shoe.length < 30) {
      this.shoe = buildShuffledShoe();
    }
    const card = this.shoe.pop()!;
    return hidden ? { ...card, hidden: true } : { ...card };
  }

  private dealRound(now: number): void {
    this.announcement = null;
    this.dealerCards = [this.drawCard(false), this.drawCard(true)];

    for (const seat of this.seats) {
      seat.outcome = null;
      seat.payout = 0;
      seat.doubled = false;
      if (seat.bet > 0) {
        seat.cards = [this.drawCard(false), this.drawCard(false)];
        const evalRes = evaluateHand(seat.cards);
        seat.total = evalRes.total;
        seat.isSoft = evalRes.isSoft;
        seat.status = evalRes.isBlackjack ? 'blackjack' : 'playing';
      } else {
        seat.cards = [];
        seat.total = 0;
        seat.isSoft = false;
        seat.status = 'waiting';
      }
    }

    this.phase = 'PLAYER_TURNS';
    this.activeTurnPlayerId = null;
    this.advancePlayerTurn(now);
  }

  private advancePlayerTurn(now: number): void {
    const nextSeat = this.seats.find((s) => s.status === 'playing');
    if (nextSeat) {
      this.activeTurnPlayerId = nextSeat.playerId;
      this.phaseEndsAt = now + BJ_TURN_MS;
      return;
    }

    // Tous les joueurs ont terminé -> tour du croupier
    this.activeTurnPlayerId = null;
    this.dealerCards = this.dealerCards.map((c) => ({ rank: c.rank, suit: c.suit }));
    const anyLiveHand = this.seats.some(
      (s) => s.bet > 0 && (s.status === 'stood' || s.status === 'blackjack')
    );

    if (anyLiveHand) {
      while (evaluateHand(this.dealerCards).total < 17) {
        this.dealerCards.push(this.drawCard(false));
      }
    }

    this.phase = 'DEALER_TURN';
    this.phaseEndsAt = now + BJ_DEALER_MS;
  }

  private finishDealerAndSettle(now: number): void {
    const dealerEval = evaluateHand(this.dealerCards);
    const dealerNaturalBJ =
      this.dealerCards.length === 2 && dealerEval.total === 21;

    const winnersText: string[] = [];

    for (const seat of this.seats) {
      if (seat.bet <= 0) continue;

      if (seat.status === 'busted') {
        seat.outcome = 'lose';
        seat.payout = 0;
      } else if (seat.status === 'blackjack') {
        if (dealerNaturalBJ) {
          seat.outcome = 'push';
          seat.payout = seat.bet;
        } else {
          seat.outcome = 'blackjack';
          seat.payout = Math.ceil(seat.bet * 2.5);
        }
      } else if (dealerNaturalBJ) {
        seat.outcome = 'lose';
        seat.payout = 0;
      } else if (dealerEval.isBusted || seat.total > dealerEval.total) {
        seat.outcome = 'win';
        seat.payout = seat.bet * 2;
      } else if (seat.total === dealerEval.total) {
        seat.outcome = 'push';
        seat.payout = seat.bet;
      } else {
        seat.outcome = 'lose';
        seat.payout = 0;
      }

      if (seat.payout > seat.bet || seat.outcome === 'blackjack') {
        winnersText.push(`${seat.pseudo} +${seat.payout} jetons`);
      }
    }

    this.phase = 'RESULT';
    this.phaseEndsAt = now + BJ_RESULT_MS;

    const dealerMsg = dealerEval.isBusted
      ? `Croupier saute (${dealerEval.total})`
      : `Croupier ${dealerEval.total}`;

    this.announcement =
      winnersText.length > 0
        ? `Blackjack : ${dealerMsg} — ${winnersText.slice(0, 3).join(' • ')}`
        : `Blackjack : ${dealerMsg}`;
  }
}
