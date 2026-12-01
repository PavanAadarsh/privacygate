// Local IndexedDB store (via Dexie). Holds only:
//  - queue: already-minimized requests waiting for connectivity
//  - vault: AES-GCM ciphertext of the user's draft
//  - keys:  non-extractable CryptoKeys (structured-cloned; their raw bytes are unreadable even to this app)
import Dexie from 'dexie';

export const db = new Dexie('privacygate');
db.version(1).stores({
  queue: '++id, queuedAt',
  vault: 'name',
  keys: 'name',
});

// Returns a stored CryptoKey, generating it once on first use.
export async function getOrCreateKey(name, create) {
  const row = await db.keys.get(name);
  if (row) return row.key;
  const key = await create();
  await db.keys.put({ name, key });
  return key;
}
