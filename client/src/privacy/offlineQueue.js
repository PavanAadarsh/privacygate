// Offline queue: remote work requested while offline is stored ALREADY MINIMIZED,
// so even the local queue never holds raw sensitive data. Flushed when the connection returns.
// (Phase 3: move to Dexie/IndexedDB + service-worker background sync.)

const KEY = 'pg.queue';

const read = () => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; }
};
const write = (q) => {
  try { localStorage.setItem(KEY, JSON.stringify(q)); } catch { /* storage unavailable */ }
};

export const queueSize = () => read().length;

export function enqueue(job) {
  const q = read();
  q.push({ ...job, queuedAt: Date.now() });
  write(q);
  return q.length;
}

// Sends each job; keeps any that fail so nothing is lost.
let flushing = false;
export async function flush(send) {
  if (flushing) return [];
  flushing = true;
  try {
    const q = read();
    write([]);
    const remaining = [];
    const results = [];
    for (const job of q) {
      try { results.push(await send(job)); } catch { remaining.push(job); }
    }
    write([...remaining, ...read()]);
    return results;
  } finally {
    flushing = false;
  }
}
