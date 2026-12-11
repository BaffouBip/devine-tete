import { normalizeRoomCode } from './roomCode';

const MAGIC_AES_GCM = 0xae;
const MAGIC_PLAIN_FALLBACK = 0xaf;
const IV_LENGTH = 12;

export interface RoomSecurityContext {
  topicNamespace: string;
  aesKey: CryptoKey | null;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function fallbackHashHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return (
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0') +
    (h1 ^ h2).toString(16).padStart(8, '0')
  );
}

/**
 * Dérive un namespace de topic opaque et une clé AES-GCM 256 bits à partir du code de salle.
 */
export async function deriveRoomSecurity(roomCode: string): Promise<RoomSecurityContext> {
  const normalized = normalizeRoomCode(roomCode);
  const seed = `devinetete-v2-room:${normalized}`;

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const nsDigest = new Uint8Array(
        await crypto.subtle.digest('SHA-256', textEncoder.encode(`ns:${seed}`))
      );
      const keyDigest = await crypto.subtle.digest(
        'SHA-256',
        textEncoder.encode(`aes:${seed}`)
      );
      const aesKey = await crypto.subtle.importKey(
        'raw',
        keyDigest,
        { name: 'AES-GCM' },
        false,
        ['encrypt', 'decrypt']
      );

      return {
        topicNamespace: toHex(nsDigest.subarray(0, 12)),
        aesKey,
      };
    } catch {
      // Basculer sur le repli si SubtleCrypto échoue dans un contexte non sécurisé
    }
  }

  return {
    topicNamespace: fallbackHashHex(seed),
    aesKey: null,
  };
}

export async function encryptFrame(
  sec: RoomSecurityContext,
  plaintext: string
): Promise<Uint8Array> {
  const plainBytes = textEncoder.encode(plaintext);

  if (sec.aesKey && typeof crypto !== 'undefined' && crypto.subtle) {
    const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
    const cipherBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      sec.aesKey,
      plainBytes
    );
    const cipherBytes = new Uint8Array(cipherBuf);
    const out = new Uint8Array(1 + IV_LENGTH + cipherBytes.length);
    out[0] = MAGIC_AES_GCM;
    out.set(iv, 1);
    out.set(cipherBytes, 1 + IV_LENGTH);
    return out;
  }

  const out = new Uint8Array(1 + plainBytes.length);
  out[0] = MAGIC_PLAIN_FALLBACK;
  out.set(plainBytes, 1);
  return out;
}

export async function decryptFrame(
  sec: RoomSecurityContext,
  frame: Uint8Array
): Promise<string | null> {
  if (frame.length < 2) return null;

  const magic = frame[0];
  if (magic === MAGIC_AES_GCM) {
    if (!sec.aesKey || frame.length < 1 + IV_LENGTH + 16 || !crypto?.subtle) {
      return null;
    }
    try {
      const iv = new Uint8Array(frame.subarray(1, 1 + IV_LENGTH));
      const cipher = new Uint8Array(frame.subarray(1 + IV_LENGTH));
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv },
        sec.aesKey,
        cipher
      );
      return textDecoder.decode(plainBuf);
    } catch {
      return null;
    }
  }

  if (magic === MAGIC_PLAIN_FALLBACK) {
    if (sec.aesKey) {
      // Refuse les trames non chiffrées lorsque AES-GCM est actif
      return null;
    }
    return textDecoder.decode(frame.subarray(1));
  }

  return null;
}
