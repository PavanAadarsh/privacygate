// Offline queue in IndexedDB. Remote work requested while offline (or when the network fails)
// is stored ALREADY MINIMIZED, so even the on-device queue never holds raw sensitive data.
// It survives reloads and is flushed when connectivity returns.
import { db } from './db.js';

export const queueSize = () => db.queue.count();

export async function enqueue(job) {
  await db.queue.add({ ...job, queuedAt: Date.now() });
  return db.queue.count();
}

let flushing = false;
// Sends jobs oldest-first; a job is deleted only after the server accepted it.
export async function flush(send) {
  if (flushing) return [];
  flushing = true;
  const results = [];
  try {
    const jobs = await db.queue.orderBy('queuedAt').toArray();
    for (const job of jobs) {
      try {
        results.push(await send(job));
        await db.queue.delete(job.id);
      } catch (e) {
        if (e.permanent) await db.queue.delete(job.id); // server rejected it: retrying won't help
        else break; // still offline: keep this and the rest in order
      }
    }
  } finally {
    flushing = false;
  }
  return results;
}
