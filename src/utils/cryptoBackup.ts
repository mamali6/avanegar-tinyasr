// Offline PIN App Lock (SHA-256 salted hash) + AES-256-GCM Encrypted Backup (Web Crypto API)

const PIN_STORAGE_KEY = 'avanegar.pinHash.v1';

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hashPin(pin: string, saltB64: string): Promise<string> {
  const data = new TextEncoder().encode(`${saltB64}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toBase64(new Uint8Array(digest));
}

export function hasPinLock(): boolean {
  try {
    return Boolean(localStorage.getItem(PIN_STORAGE_KEY));
  } catch {
    return false;
  }
}

export async function setPinLock(pin: string): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const saltB64 = toBase64(salt);
  const hash = await hashPin(pin, saltB64);
  localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify({ salt: saltB64, hash }));
}

export function clearPinLock(): void {
  localStorage.removeItem(PIN_STORAGE_KEY);
}

export async function verifyPinLock(pin: string): Promise<boolean> {
  try {
    const raw = localStorage.getItem(PIN_STORAGE_KEY);
    if (!raw) return true;
    const { salt, hash } = JSON.parse(raw) as { salt: string; hash: string };
    const candidate = await hashPin(pin, salt);
    return candidate === hash;
  } catch {
    return false;
  }
}

async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 120_000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBackupJson(plainJson: string, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plainJson)
  );
  return JSON.stringify(
    {
      avanegarEncrypted: 1,
      alg: 'AES-256-GCM',
      salt: toBase64(salt),
      iv: toBase64(iv),
      data: toBase64(new Uint8Array(cipher)),
    },
    null,
    2
  );
}

export function isEncryptedBackup(rawText: string): boolean {
  try {
    const obj = JSON.parse(rawText);
    return Boolean(obj && obj.avanegarEncrypted === 1 && obj.data && obj.iv && obj.salt);
  } catch {
    return false;
  }
}

export async function decryptBackupJson(encryptedJson: string, password: string): Promise<string> {
  const obj = JSON.parse(encryptedJson) as { salt: string; iv: string; data: string };
  const salt = fromBase64(obj.salt);
  const iv = fromBase64(obj.iv);
  const data = fromBase64(obj.data);
  const key = await deriveAesKey(password, salt);
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      data as BufferSource
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error('رمز عبور بکاپ اشتباه است یا فایل آسیب دیده است.');
  }
}
