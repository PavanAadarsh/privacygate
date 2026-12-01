// Encrypted local vault: lets the user resume later without the data ever leaving the device.
// AES-256-GCM with a non-extractable key held in IndexedDB. Only ciphertext is stored, and the
// raw statement is never saved (only the features computed from it).
import { db, getOrCreateKey } from './db.js';

const vaultKey = () =>
  getOrCreateKey('vault', () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']));

export async function saveVault(data) {
  const key = await vaultKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(data));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
  await db.vault.put({ name: 'draft', iv, cipher, savedAt: Date.now(), bytes: cipher.byteLength });
  return { savedAt: Date.now(), bytes: cipher.byteLength };
}

export async function loadVault() {
  const row = await db.vault.get('draft');
  if (!row) return null;
  try {
    const key = await vaultKey();
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: row.iv }, key, row.cipher);
    return { data: JSON.parse(new TextDecoder().decode(plain)), savedAt: row.savedAt, bytes: row.bytes };
  } catch {
    return null; // key rotated or data tampered with: GCM authentication fails, nothing is returned
  }
}

export async function clearVault() {
  await db.vault.delete('draft');
}

// Peek at what is actually on disk: proves it is ciphertext.
export async function vaultPreview() {
  const row = await db.vault.get('draft');
  if (!row) return null;
  const bytes = new Uint8Array(row.cipher).slice(0, 24);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ');
}
