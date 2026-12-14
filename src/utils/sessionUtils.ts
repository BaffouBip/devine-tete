import type { GameMode, GamePhase } from '../types/game';

const TAB_ID_KEY = 'devinetete_tab_id';
const SESSION_KEY = 'devinetete_session';
const LAST_PSEUDO_KEY = 'devinetete_last_pseudo';
const NOTES_PREFIX = 'devinetete_notes_';

export interface StoredSession {
  playerId: string;
  pseudo: string;
  roomCode: string;
  role: 'host' | 'client';
  gameMode?: GameMode;
  phase?: GamePhase;
  updatedAt: number;
}

export function generatePlayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Isole chaque onglet navigateur tout en préservant l'état en cas de
 * rafraîchissement accidentel (F5) sur le même onglet.
 * Retourne la session précédente uniquement s'il s'agit d'un rafraîchissement du même onglet.
 */
export function initTabSession(): StoredSession | null {
  if (typeof window === 'undefined') return null;

  try {
    const savedTabId = window.sessionStorage.getItem(TAB_ID_KEY);
    const expectedWindowName = savedTabId ? `dt_${savedTabId}` : '';

    if (savedTabId && window.name === expectedWindowName) {
      return getStoredSession();
    }

    // Nouvel onglet ou onglet dupliqué : on repart d'une session propre
    const newTabId = generatePlayerId();
    window.sessionStorage.setItem(TAB_ID_KEY, newTabId);
    window.name = `dt_${newTabId}`;
    window.sessionStorage.removeItem(SESSION_KEY);
    return null;
  } catch {
    return null;
  }
}

export function getStoredSession(): StoredSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (!parsed.playerId || !parsed.pseudo || !parsed.roomCode || !parsed.role) {
      return null;
    }
    return {
      playerId: parsed.playerId,
      pseudo: parsed.pseudo,
      roomCode: parsed.roomCode,
      role: parsed.role,
      gameMode: parsed.gameMode,
      phase: parsed.phase,
      updatedAt: parsed.updatedAt ?? Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveStoredSession(session: StoredSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ ...session, updatedAt: Date.now() })
    );
  } catch {
    // Ignorer si sessionStorage indisponible
  }
}

export function clearStoredSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignorer
  }
}

export function saveLastPseudo(pseudo: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_PSEUDO_KEY, pseudo);
  } catch {
    // Ignorer
  }
}

export function getLastPseudo(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(LAST_PSEUDO_KEY) ?? '';
  } catch {
    return '';
  }
}

export function getPlayerNotes(roomCode: string, roundNumber: number): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(`${NOTES_PREFIX}${roomCode}_${roundNumber}`) ?? '';
  } catch {
    return '';
  }
}

export function savePlayerNotes(roomCode: string, roundNumber: number, content: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${NOTES_PREFIX}${roomCode}_${roundNumber}`, content);
  } catch {
    // Ignorer
  }
}
