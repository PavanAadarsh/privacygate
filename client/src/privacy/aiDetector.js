// Main-thread client for the on-device AI PII detector (ner.worker.js).
// Only free-text fields are analysed; structured fields are handled by deterministic rules.

export const AI_FIELDS = ['fullName', 'address', 'employer', 'purpose'];

let worker;
let nextId = 1;
const pending = new Map();
const statusListeners = new Set();
let status = { state: 'idle', pct: 0 };

const setStatus = (s) => {
  status = { ...status, ...s };
  statusListeners.forEach((fn) => fn(status));
};
export const onStatus = (fn) => {
  statusListeners.add(fn);
  fn(status);
  return () => statusListeners.delete(fn);
};

function ensureWorker() {
  if (worker) return worker;
  setStatus({ state: 'loading', pct: 0 });
  worker = new Worker(new URL('../workers/ner.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const msg = e.data;
    if (msg.type === 'progress') return setStatus({ state: 'loading', pct: msg.pct });
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.type === 'result') {
      setStatus({ state: 'ready', pct: 100, ms: msg.ms });
      p?.resolve(msg.results);
    } else {
      setStatus({ state: 'error', error: msg.error });
      p?.reject(new Error(msg.error));
    }
  };
  worker.onerror = (e) => setStatus({ state: 'error', error: e.message || 'worker failed to start' });
  return worker;
}

export function detect(texts) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ensureWorker().postMessage({ id, texts });
  });
}

// Purpose of loan: the free text stays on the device; only a coarse category is shared.
const PURPOSES = [
  ['medical', /medic|hospital|surgery|treatment|doctor|health|diagnos|therapy|cancer|diabet/i],
  ['education', /educat|college|universit|school|fees|course|tuition|degree/i],
  ['wedding', /wedding|marriage|shaadi/i],
  ['home', /home|house|flat|renovat|repair|interior|rent/i],
  ['vehicle', /\bcar\b|bike|vehicle|scooter|two[- ]wheeler/i],
  ['travel', /travel|trip|vacation|holiday|tour/i],
  ['business', /business|shop|startup|inventory|working capital/i],
  ['debt-consolidation', /debt|consolidat|credit card|repay|outstanding/i],
];
export const purposeCategory = (text) => PURPOSES.find(([, re]) => re.test(text ?? ''))?.[0] ?? (text?.trim() ? 'other' : 'unspecified');

// Special-category personal data (health etc.) found by meaning, not by pattern.
export const isHealthRelated = (text) => /medic|hospital|surgery|treatment|doctor|health|diagnos|therapy|cancer|diabet|pregnan|mental/i.test(text ?? '');
