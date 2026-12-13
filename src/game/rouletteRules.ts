import type { MiniGameId } from '../types/game';

export const ROULETTE_CHIPS = [10, 25, 50, 100, 200] as const;
export type RouletteChipValue = (typeof ROULETTE_CHIPS)[number];

export const ROULETTE_BETTING_MS = 25_000;
export const ROULETTE_SPIN_MS = 6_500;
export const ROULETTE_RESULT_MS = 5_000;

export const EUROPEAN_WHEEL_ORDER = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1,
  20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
] as const;

export const RED_NUMBERS = new Set<number>([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);

export type PocketColor = 'green' | 'red' | 'black';

const OUTSIDE_KEYS = new Set<string>([
  'RED',
  'BLACK',
  'EVEN',
  'ODD',
  'LOW',
  'HIGH',
  'DOZEN_1',
  'DOZEN_2',
  'DOZEN_3',
  'COL_1',
  'COL_2',
  'COL_3',
]);

export function getPocketColor(n: number): PocketColor {
  if (n === 0) return 'green';
  return RED_NUMBERS.has(n) ? 'red' : 'black';
}

export function isValidBetKey(betKey: string): boolean {
  if (OUTSIDE_KEYS.has(betKey)) return true;
  if (betKey.startsWith('NUM_')) {
    const raw = Number(betKey.slice(4));
    return Number.isInteger(raw) && raw >= 0 && raw <= 36 && betKey === `NUM_${raw}`;
  }
  return false;
}

export function getBetMultiplier(betKey: string): number {
  if (betKey.startsWith('NUM_')) return 36;
  if (betKey.startsWith('DOZEN_') || betKey.startsWith('COL_')) return 3;
  return 2;
}

export function formatBetKeyFr(betKey: string): string {
  switch (betKey) {
    case 'RED':
      return 'Rouge';
    case 'BLACK':
      return 'Noir';
    case 'EVEN':
      return 'Pair';
    case 'ODD':
      return 'Impair';
    case 'LOW':
      return '1–18';
    case 'HIGH':
      return '19–36';
    case 'DOZEN_1':
      return '1ère 12';
    case 'DOZEN_2':
      return '2ème 12';
    case 'DOZEN_3':
      return '3ème 12';
    case 'COL_1':
      return '2 à 1 (Bas)';
    case 'COL_2':
      return '2 à 1 (Milieu)';
    case 'COL_3':
      return '2 à 1 (Haut)';
    default:
      if (betKey.startsWith('NUM_')) {
        return `N° ${betKey.slice(4)}`;
      }
      return betKey;
  }
}

export function isWinningBet(betKey: string, winningNumber: number): boolean {
  if (betKey.startsWith('NUM_')) {
    return Number(betKey.slice(4)) === winningNumber;
  }
  if (winningNumber === 0) {
    return false;
  }

  switch (betKey) {
    case 'RED':
      return RED_NUMBERS.has(winningNumber);
    case 'BLACK':
      return !RED_NUMBERS.has(winningNumber);
    case 'EVEN':
      return winningNumber % 2 === 0;
    case 'ODD':
      return winningNumber % 2 === 1;
    case 'LOW':
      return winningNumber >= 1 && winningNumber <= 18;
    case 'HIGH':
      return winningNumber >= 19 && winningNumber <= 36;
    case 'DOZEN_1':
      return winningNumber >= 1 && winningNumber <= 12;
    case 'DOZEN_2':
      return winningNumber >= 13 && winningNumber <= 24;
    case 'DOZEN_3':
      return winningNumber >= 25 && winningNumber <= 36;
    case 'COL_1':
      return winningNumber % 3 === 1;
    case 'COL_2':
      return winningNumber % 3 === 2;
    case 'COL_3':
      return winningNumber % 3 === 0;
    default:
      return false;
  }
}

export function computeBetPayout(betKey: string, amount: number, winningNumber: number): number {
  if (!isValidBetKey(betKey) || amount <= 0) return 0;
  return isWinningBet(betKey, winningNumber) ? amount * getBetMultiplier(betKey) : 0;
}

/**
 * Convertit un score de fin de partie d'un mini-jeu en Points convertibles au casino.
 */
export function calculateMiniGameEarnedPoints(gameId: MiniGameId, score: number): number {
  if (!Number.isFinite(score) || score <= 0) return 0;
  const s = Math.floor(score);
  switch (gameId) {
    case 'flappy':
      return s * 10;
    case 'aim':
      return s * 3;
    case 'dodge':
      return s * 2;
    case 'tetris':
      return Math.max(2, Math.floor(s / 4));
    case 'roulette':
      return 0;
  }
}
