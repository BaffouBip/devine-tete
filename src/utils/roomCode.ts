const ROOM_WORDS = [
  'LION',
  'TIGRE',
  'PANDA',
  'ROBOT',
  'FUSEE',
  'PIRATE',
  'NINJA',
  'DRAGON',
  'KOALA',
  'RENARD',
  'HIBOU',
  'ECLAIR',
  'COMETE',
  'CACTUS',
  'PIXEL',
  'ASTRO',
  'MAGIE',
  'DISCO',
  'ZEBRE',
  'PHARE',
  'TITAN',
  'COSMOS',
  'BRAVO',
  'SOLAR',
  'ORION',
  'ATLAS',
  'LOTUS',
  'OMEGA',
  'RUBIS',
  'TOPAZ',
  'JOKER',
  'MANGO',
  'TORNAD',
  'NEBULA',
  'POLAR',
];

const SAFE_DIGITS = '23456789';

/**
 * Génère un code de salle lisible et sans ambiguïté (ex: LION-482).
 */
export function generateRoomCode(): string {
  const randomBuffer = new Uint32Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(randomBuffer);
  } else {
    for (let i = 0; i < randomBuffer.length; i++) {
      randomBuffer[i] = Math.floor(Math.random() * 0xffffffff);
    }
  }

  const word = ROOM_WORDS[randomBuffer[0] % ROOM_WORDS.length];
  let suffix = '';
  for (let i = 1; i <= 3; i++) {
    suffix += SAFE_DIGITS[randomBuffer[i] % SAFE_DIGITS.length];
  }
  return `${word}-${suffix}`;
}

/**
 * Normalise une clé de salle saisie par l'utilisateur (majuscules, tirets propres).
 */
export function normalizeRoomCode(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);
}

export function isValidRoomCode(code: string): boolean {
  const normalized = normalizeRoomCode(code);
  return normalized.length >= 3 && normalized.length <= 20;
}

/**
 * Construit le lien d'invitation complet compatible avec GitHub Pages (sous-chemin inclus).
 */
export function buildInviteUrl(roomCode: string): string {
  const normalized = normalizeRoomCode(roomCode);
  const url = new URL(window.location.href);
  url.hash = '';
  url.search = '';
  url.searchParams.set('room', normalized);
  return url.toString();
}

/**
 * Extrait le paramètre `?room=...` de l'URL courante s'il existe.
 */
export function getRoomCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('room');
  if (!raw) return null;
  const normalized = normalizeRoomCode(raw);
  return normalized.length >= 3 ? normalized : null;
}
