import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { LENDERS, MARKET_RATES } from './lenders.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// In dev the Vite proxy expects 4000; in production (Render/Railway) the platform's PORT is used.
const PORT = process.argv.includes('--dev') ? 4000 : process.env.PORT ?? 4000;

// ---------- storage: only minimized payloads are ever written ----------
const db = new DatabaseSync(process.env.DB_PATH ?? path.join(__dirname, 'privacygate.db'));
db.exec(`CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  received_at TEXT NOT NULL,
  pid TEXT NOT NULL,
  payload TEXT NOT NULL,
  bytes INTEGER NOT NULL
)`);

// ---------- minimization contract: the server refuses anything outside it ----------
const BANDS = {
  incomeBand: { '<25k': [0, 25000], '25k-50k': [25000, 50000], '50k-1L': [50000, 100000], '1L-2L': [100000, 200000], '2L+': [200000, Infinity] },
  foirBand: { '<0.2': [0, 0.2], '0.2-0.35': [0.2, 0.35], '0.35-0.5': [0.35, 0.5], '0.5+': [0.5, Infinity] },
  ageBand: { '18-25': [18, 26], '26-35': [26, 36], '36-45': [36, 46], '46-60': [46, 61], '60+': [61, 200] },
  loanBand: { '<2L': [0, 200000], '2L-5L': [200000, 500000], '5L-10L': [500000, 1000000], '10L-25L': [1000000, 2500000], '25L+': [2500000, Infinity] },
};
const SCHEMA = {
  pid: (v) => typeof v === 'string' && /^[a-f0-9]{16}$/.test(v),
  incomeBand: (v) => v in BANDS.incomeBand,
  foirBand: (v) => v in BANDS.foirBand,
  ageBand: (v) => v in BANDS.ageBand,
  loanBand: (v) => v in BANDS.loanBand,
  stability: (v) => ['A', 'B', 'C', 'D'].includes(v),
  region: (v) => /^(North|West|South|East)-[12]$|^Unknown$/.test(v),
  employment: (v) => ['salaried', 'self-employed', 'other'].includes(v),
  purposeCategory: (v) =>
    ['medical', 'education', 'wedding', 'home', 'vehicle', 'travel', 'business', 'debt-consolidation', 'other', 'unspecified'].includes(v),
  savingsRate: (v) => typeof v === 'number' && v >= 0 && v <= 1,
};
// Defense in depth: reject anything that looks like raw PII even if a field name is allowed.
const PII_PATTERNS = [/\b\d{12}\b/, /\b[A-Z]{5}\d{4}[A-Z]\b/, /\b[6-9]\d{9}\b/, /@/];

function validateMinimal(body) {
  const errors = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) return ['body must be a JSON object'];
  for (const key of Object.keys(body)) {
    if (!(key in SCHEMA)) errors.push(`field "${key}" is not allowed (not in minimization contract)`);
    else if (!SCHEMA[key](body[key])) errors.push(`field "${key}" has an invalid value`);
    if (typeof body[key] === 'string' && key !== 'pid' && PII_PATTERNS.some((re) => re.test(body[key]))) {
      errors.push(`field "${key}" looks like raw PII`);
    }
  }
  for (const key of Object.keys(SCHEMA)) if (!(key in body)) errors.push(`missing field "${key}"`);
  return errors;
}

const STABILITY_RANK = { A: 4, B: 3, C: 2, D: 1 };

// Coarse matching: every offer that COULD fit someone in this bucket.
function candidatesFor(p) {
  const [, incomeHi] = BANDS.incomeBand[p.incomeBand];
  const [foirLo] = BANDS.foirBand[p.foirBand];
  const [ageLo, ageHi] = BANDS.ageBand[p.ageBand];
  const [loanLo] = BANDS.loanBand[p.loanBand];
  return LENDERS.filter(
    (o) =>
      o.minIncome < incomeHi &&
      o.maxFoir > foirLo &&
      o.maxLoan >= loanLo &&
      o.minAge < ageHi &&
      o.maxAge >= ageLo &&
      STABILITY_RANK[p.stability] >= STABILITY_RANK[o.minStability]
  );
}

const app = express();
app.disable('x-powered-by');

// Security headers. connect-src 'self' means the browser itself refuses to send data to any other
// origin: even injected or third-party script could not exfiltrate the user's data.
app.use((_req, res, next) => {
  res.set({
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self' 'wasm-unsafe-eval'", // WebAssembly for the on-device AI model; no JS eval
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "connect-src 'self'",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  });
  next();
});

app.use(express.json({ limit: '4kb' })); // a minimized payload never needs more

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.get('/api/market-rates', (_req, res) => res.json(MARKET_RATES));

app.post('/api/eligibility', (req, res) => {
  const errors = validateMinimal(req.body);
  if (errors.length) return res.status(422).json({ rejected: true, errors });
  const raw = JSON.stringify(req.body);
  db.prepare('INSERT INTO requests (received_at, pid, payload, bytes) VALUES (?, ?, ?, ?)').run(
    new Date().toISOString(),
    req.body.pid,
    raw,
    Buffer.byteLength(raw)
  );
  const offers = candidatesFor(req.body);
  res.json({
    bucket: `${req.body.incomeBand} · FOIR ${req.body.foirBand} · ${req.body.loanBand}`,
    candidates: offers,
    note: 'Candidates for your bucket. Final eligibility is computed on your device.',
  });
});

// Server's-eye view: exactly what the backend holds. Nothing else exists.
app.get('/api/server-view', (_req, res) => {
  const rows = db.prepare('SELECT * FROM requests ORDER BY id DESC LIMIT 50').all();
  const stats = db.prepare('SELECT COUNT(*) AS total, COUNT(DISTINCT pid) AS pseudonyms, COALESCE(AVG(bytes),0) AS avgBytes FROM requests').get();
  res.json({
    rows: rows.map((r) => ({ ...r, payload: JSON.parse(r.payload) })),
    stats,
    columns: Object.keys(SCHEMA),
  });
});

app.delete('/api/server-view', (_req, res) => {
  db.exec('DELETE FROM requests');
  res.json({ cleared: true });
});

// In production, serve the built client from the same origin.
const dist = path.join(__dirname, '..', 'client', 'dist');
app.use(express.static(dist));
app.get(/^(?!\/api).*/, (_req, res, next) => res.sendFile(path.join(dist, 'index.html'), (err) => err && next()));

app.listen(PORT, () => console.log(`PrivacyGate listening on port ${PORT}`));
