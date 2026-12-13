import type {
  RouletteLiveBet,
  RoulettePhase,
  RoulettePlayerResult,
  RouletteState,
} from '../types/game';
import {
  computeBetPayout,
  getPocketColor,
  isValidBetKey,
  ROULETTE_BETTING_MS,
  ROULETTE_CHIPS,
  ROULETTE_RESULT_MS,
  ROULETTE_SPIN_MS,
} from './rouletteRules';

function randomUniformInt(maxExclusive: number): number {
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

const VALID_CHIP_SET = new Set<number>(ROULETTE_CHIPS);

/**
 * Contrôleur partagé pour la boucle continue de Roulette Casino (25 s mises -> 6,5 s rotation -> 5 s résultats).
 * Utilisé côté Hôte en multijoueur ET localement hors salle.
 */
export class RouletteLoopController {
  private roundId = 1;
  private phase: RoulettePhase = 'BETTING';
  private phaseEndsAt: number;
  private winningNumber: number | null = null;
  private bets: RouletteLiveBet[] = [];
  private results: RoulettePlayerResult[] = [];
  private announcement: string | null = null;
  private history: number[] = [];

  constructor(now = Date.now()) {
    this.phaseEndsAt = now + ROULETTE_BETTING_MS;
  }

  public getState(): RouletteState {
    return {
      roundId: this.roundId,
      phase: this.phase,
      phaseEndsAt: this.phaseEndsAt,
      bettingDurationSec: Math.round(ROULETTE_BETTING_MS / 1000),
      winningNumber: this.winningNumber,
      bets: this.bets.map((b) => ({ ...b })),
      results: this.results.map((r) => ({ ...r })),
      announcement: this.announcement,
      history: [...this.history],
    };
  }

  public placeBet(
    playerId: string,
    pseudo: string,
    betKey: string,
    amount: number
  ): boolean {
    if (this.phase !== 'BETTING') return false;
    if (!isValidBetKey(betKey)) return false;
    if (!VALID_CHIP_SET.has(amount)) return false;

    const existing = this.bets.find(
      (b) => b.playerId === playerId && b.betKey === betKey
    );
    if (existing) {
      existing.amount += amount;
      existing.pseudo = pseudo;
    } else {
      this.bets.push({
        playerId,
        pseudo,
        betKey,
        amount,
      });
    }
    return true;
  }

  public clearPlayerBets(playerId: string): number {
    if (this.phase !== 'BETTING') return 0;
    let refunded = 0;
    this.bets = this.bets.filter((b) => {
      if (b.playerId === playerId) {
        refunded += b.amount;
        return false;
      }
      return true;
    });
    return refunded;
  }

  public tick(now = Date.now()): boolean {
    if (now < this.phaseEndsAt) {
      return false;
    }

    if (this.phase === 'BETTING') {
      this.phase = 'SPINNING';
      this.winningNumber = randomUniformInt(37);
      this.phaseEndsAt = now + ROULETTE_SPIN_MS;
      this.results = [];
      this.announcement = null;
      return true;
    }

    if (this.phase === 'SPINNING') {
      const winNum = this.winningNumber ?? 0;
      this.phase = 'RESULT';
      this.phaseEndsAt = now + ROULETTE_RESULT_MS;
      this.history = [winNum, ...this.history].slice(0, 12);

      const byPlayer = new Map<string, RoulettePlayerResult>();
      for (const bet of this.bets) {
        const current = byPlayer.get(bet.playerId) ?? {
          playerId: bet.playerId,
          pseudo: bet.pseudo,
          totalBet: 0,
          totalWon: 0,
          netProfit: 0,
        };
        current.totalBet += bet.amount;
        current.totalWon += computeBetPayout(bet.betKey, bet.amount, winNum);
        current.netProfit = current.totalWon - current.totalBet;
        byPlayer.set(bet.playerId, current);
      }

      this.results = Array.from(byPlayer.values()).sort(
        (a, b) => b.totalWon - a.totalWon || b.netProfit - a.netProfit
      );

      const colorLabel =
        getPocketColor(winNum) === 'green'
          ? 'Vert'
          : getPocketColor(winNum) === 'red'
            ? 'Rouge'
            : 'Noir';

      if (this.results.length === 0) {
        this.announcement = `Numéro ${winNum} (${colorLabel}) — Aucune mise sur ce tour.`;
      } else {
        const winners = this.results.filter((r) => r.totalWon > 0);
        if (winners.length === 0) {
          this.announcement = `Numéro ${winNum} (${colorLabel}) — La banque remporte ce tour !`;
        } else {
          const topList = winners
            .slice(0, 3)
            .map((w) => `${w.pseudo} +${w.totalWon} jetons`)
            .join(' • ');
          this.announcement = `Numéro ${winNum} (${colorLabel}) — ${topList}`;
        }
      }
      return true;
    }

    // RESULT -> nouveau tour BETTING automatique en boucle
    this.roundId += 1;
    this.phase = 'BETTING';
    this.phaseEndsAt = now + ROULETTE_BETTING_MS;
    this.winningNumber = null;
    this.bets = [];
    this.results = [];
    this.announcement = null;
    return true;
  }
}
