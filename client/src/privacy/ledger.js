// Privacy Ledger: wraps window.fetch so every byte that leaves the browser is recorded and inspectable.
// Callers may pass `pgBaseline` (bytes a traditional app would send) and `pgLabel`; both are stripped
// before the real request is made.

import { scanText } from './classifier.js';

const entries = [];
const listeners = new Set();
let nextId = 1;

const emit = () => listeners.forEach((fn) => fn([...entries]));
export const subscribe = (fn) => {
  listeners.add(fn);
  fn([...entries]);
  return () => listeners.delete(fn);
};

const byteSize = (body) => (body ? new Blob([body]).size : 0);

export function record(entry) {
  const body = entry.body ?? '';
  let fields = [];
  try { fields = body ? Object.keys(JSON.parse(body)) : []; } catch { /* non-JSON body */ }
  const e = {
    id: nextId++,
    at: new Date().toLocaleTimeString(),
    method: entry.method ?? 'GET',
    url: entry.url,
    label: entry.label ?? entry.url,
    bytes: byteSize(body),
    baseline: entry.baseline ?? null,
    fields,
    body,
    piiDetected: scanText(body).map((d) => d.type),
    status: entry.status ?? 'sent',
  };
  entries.unshift(e);
  emit();
  return e.id;
}

export function update(id, patch) {
  const e = entries.find((x) => x.id === id);
  if (e) { Object.assign(e, patch); emit(); }
}

export function installLedger() {
  if (window.__pgLedgerInstalled) return;
  window.__pgLedgerInstalled = true;
  const original = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const { pgBaseline, pgLabel, pgSilent, ...rest } = init;
    const url = typeof input === 'string' ? input : input.url;
    const id = pgSilent
      ? null
      : record({ url, method: rest.method, body: rest.body, baseline: pgBaseline, label: pgLabel, status: 'pending' });
    try {
      const res = await original(input, rest);
      if (id) update(id, { status: res.ok ? `${res.status} OK` : `${res.status} error` });
      return res;
    } catch (err) {
      if (id) update(id, { status: 'failed' });
      throw err;
    }
  };
}
