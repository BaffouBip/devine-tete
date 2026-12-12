const MAGIC_ADMIN_RSA_AES = 0xad;
const IV_LENGTH = 12;

/**
 * Clé publique RSA-OAEP 2048 bits (SPKI Base64).
 * Permet aux hôtes de chiffrer les données de supervision de façon à ce que
 * seul le détenteur de la clé privée déverrouillée par le mot de passe puisse les lire.
 */
const ADMIN_PUBLIC_KEY_SPKI_B64 =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAidmA7Ung36gLLNSpHx98iFsguXjccurptrjpUC++rYuFA8CtXaDSu92RP6U4JbMUf2EVyEDx0EH8exB+IpUFeBW9qh++NlNk7hup9ooJ1OHVGZda9rl0ZihWFDtK04fNLFICzvilOe7z6bvbnFrMHMxTKqWs69i/MCnMtKWTWfIMIjhYHfLJ3zsGSqDb4Eaco6r7KJLXGkmMPZdPSkFvi+I3B0lDcaMFyNVzqUjAJtR/TIn+WNucHW5cw8HqS4SrQczmnQkF7UapU7Ziw962OAqqTEHRiodMpZWpbdo5iqcljUkj5scfAvImRcv9O9AWOOys7IWSJZWldWejMmNGIwIDAQAB';

const ADMIN_PBKDF2_SALT_B64 = 'zx0erY0jn1XALuMBoLfasg==';
const ADMIN_WRAPPED_IV_B64 = '3tb6Gtv1vab7Gmr1';
const ADMIN_WRAPPED_PRIVATE_KEY_B64 =
  'FNzC5k1jJEMhDYJshm+1FRAeJGUfFbwpQGDjS4MytmTqQe9kdmliyQJY1q+/3erubJDmZFZ11G9no8ikdZGik29Kppm2/ZrWxtYe2QWyEOuWPwjKCzLSLcLgXPGOQR27RBYKQVZWynKW4RGUJ0nqVHTdzEnoVeNpAeiMiaDJfpCk+3ApenY26ybIvydv83jJwYPQuyJE3oG011qzhOaBpHgbKljrfZv8VyxjzBweK4SYfrVZfCKcKFInMmpDteVD1jnZJ/1x/n4LRzuwpF+dACZp+1wjH1rs32iT1H8v6GmtixTOlx+g4I+uWoNHRSBvgyxOizr8a5HK9oV5btTvlSf4NgSZiLSGdHC6ogKltzIKTknl1hvnb4rTXNyzAL0ZUp+R2bV6PVHA5ihPn/MTZqRvu0s6f/XLLbLLx2VxPfwhLrw2TyEY/Vyjq2zV4fQtg6R1Q7700jx8FxtLitqgw4kKRdKtyFAvODjjRuhUIVlzYzYTSw+7q2ED4k/vr9nJm824QdsyxM10iVMLilwhKnUZE4wyEakPguQfpwmjrx7UOpvVgYBb1Ir1R1L0MiAY6bJxuYw8OyknZsr/GeNnkCw4mqZDQSPMLMXeZpkd0QiZzcTtVE+L3Pn3gPb4YvXvUM88FmdLJ3OBanhx43VorxgXj5d9eQGc5rtL6vh3a+PQ5TIMncZr7McuW169+mquxJqIZSdLUhFtsT1mcZOm1+rfpQUf/oJotnnOtFYnTa0gZ2e1wC6zVjjq3lt7a4oG7rKryJsGbrw1pQV8anweNt2HfNMa5fx9gI08U1yPsKk7M6fhjXCigoCMEVBvIIYkzLdVhiBmWp+CYss7btUl4hyM10kjgLK6uQld9Sn2e2wNqOxFHumOfL+zh1/lSOjTVMvJ8znJPOfWo0X+F+xiR3uy+hyryJv1xHU1Tj2fGkEtQgpPdqnoYdKG+KSza3howOELGIvsZCvRvfW1p9d6WBmoQMJ3PbiS2q6uNcukIbdzXrMCQNT5r/LU/13tMPLl7VdL01XboEczO0k3wRje2njajHIfdzjC9CFLWKe5pL2NDjtHoD4mI07W4oL01gWvYcwV/EGalC/mI5MyrC3mAoF7DXU7vEsBi9hWhyZT41pUiZtCV3sIVWE0g5Mx+VaVhkbrIVa6qt9cyAop7qio145vaZ1BHHnHvRpNDwP60NcWhbIifbF2fTR2g8F15AIQFR4ylXAOBtc2MoolNpkToyOtUuZWBGFSy+qp+iLu7FqSPHRyUCt1nPmQ+y1xSfphAhgosGPWRTEJZregKr7g2ems6XV+HEfI3HRQE7xKxDPeume0v+M6KGURv04L1z3K/dYMJrJVbf8N0SKxi6nyTt12Qc5xhlvWnDTArR+VXpsbwsRRFld0CvK+zy7JaJ32JCnAy6sr46oGUDQeljLK2En+EsRDNA5QdMNryMtpgBv9DCjYjHohDHHruzqGAhK+AknehgBhLmkIVe58foDzpFHBXTcMelHqrpBV7UnjB/scSLqUsNmBUG7zCMtbncVAUABwFtXrr9jOarY2SlhF04nB15BWUNvZWB+eDE+ATmfqypFdk1bmYePCV37owECpT+pnGMEuH6ZgiXtyUd8yQxy9G8fkJIct5AeBYhk0Sby9yA==';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

let cachedPublicKeyPromise: Promise<CryptoKey> | null = null;

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function getAdminPublicKey(): Promise<CryptoKey> {
  if (!cachedPublicKeyPromise) {
    if (typeof crypto === 'undefined' || !crypto.subtle) {
      return Promise.reject(new Error('WebCrypto Subtle indisponible dans ce navigateur.'));
    }
    const spki = base64ToBytes(ADMIN_PUBLIC_KEY_SPKI_B64);
    cachedPublicKeyPromise = crypto.subtle.importKey(
      'spki',
      spki,
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      false,
      ['encrypt']
    );
  }
  return cachedPublicKeyPromise;
}

/**
 * Déverrouille la clé privée RSA-OAEP de l'administrateur à partir du mot de passe.
 * Retourne `null` si le mot de passe est incorrect (échec d'authentification AES-GCM).
 */
export async function unlockAdminPrivateKey(password: string): Promise<CryptoKey | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle || !password) {
    return null;
  }

  try {
    const baseKey = await crypto.subtle.importKey(
      'raw',
      textEncoder.encode(password),
      'PBKDF2',
      false,
      ['deriveKey']
    );

    const wrappingKey = await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: base64ToBytes(ADMIN_PBKDF2_SALT_B64),
        iterations: 100000,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );

    const pkcs8 = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(ADMIN_WRAPPED_IV_B64) },
      wrappingKey,
      base64ToBytes(ADMIN_WRAPPED_PRIVATE_KEY_B64)
    );

    return await crypto.subtle.importKey(
      'pkcs8',
      pkcs8,
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      false,
      ['decrypt']
    );
  } catch {
    return null;
  }
}

/**
 * Chiffre un message JSON de télémétrie avec une clé AES-GCM 256 éphémère
 * enveloppée par la clé publique RSA-OAEP de l'administrateur.
 */
export async function encryptForAdmin(plaintext: string): Promise<Uint8Array> {
  const pubKey = await getAdminPublicKey();
  const rawAesKey = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));

  const aesKey = await crypto.subtle.importKey(
    'raw',
    rawAesKey,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    textEncoder.encode(plaintext)
  );
  const cipherBytes = new Uint8Array(cipherBuf);

  const wrappedBuf = await crypto.subtle.encrypt(
    { name: 'RSA-OAEP' },
    pubKey,
    rawAesKey
  );
  const wrappedBytes = new Uint8Array(wrappedBuf);

  const out = new Uint8Array(3 + wrappedBytes.length + IV_LENGTH + cipherBytes.length);
  out[0] = MAGIC_ADMIN_RSA_AES;
  out[1] = (wrappedBytes.length >> 8) & 0xff;
  out[2] = wrappedBytes.length & 0xff;
  out.set(wrappedBytes, 3);
  out.set(iv, 3 + wrappedBytes.length);
  out.set(cipherBytes, 3 + wrappedBytes.length + IV_LENGTH);
  return out;
}

/**
 * Déchiffre une trame reçue sur le topic Admin à l'aide de la clé privée déverrouillée.
 */
export async function decryptAsAdmin(
  privateKey: CryptoKey,
  frame: Uint8Array
): Promise<string | null> {
  if (frame.length < 4 || frame[0] !== MAGIC_ADMIN_RSA_AES || !crypto?.subtle) {
    return null;
  }

  const wrappedLen = (frame[1] << 8) | frame[2];
  const minTotal = 3 + wrappedLen + IV_LENGTH + 16;
  if (wrappedLen <= 0 || frame.length < minTotal) {
    return null;
  }

  try {
    const wrappedKey = new Uint8Array(frame.subarray(3, 3 + wrappedLen));
    const iv = new Uint8Array(
      frame.subarray(3 + wrappedLen, 3 + wrappedLen + IV_LENGTH)
    );
    const cipherBytes = new Uint8Array(frame.subarray(3 + wrappedLen + IV_LENGTH));

    const rawAesBuf = await crypto.subtle.decrypt(
      { name: 'RSA-OAEP' },
      privateKey,
      wrappedKey
    );

    const aesKey = await crypto.subtle.importKey(
      'raw',
      rawAesBuf,
      { name: 'AES-GCM' },
      false,
      ['decrypt']
    );

    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      cipherBytes
    );

    return textDecoder.decode(plainBuf);
  } catch {
    return null;
  }
}
