# 🔒 PrivacyGate

**Your data stays home. Only the answer travels.**

A browser-first architecture where sensitive computation happens on the user's device and the server receives only the minimum representation it needs. Demonstrated as a loan pre-eligibility app: your bank statement, Aadhaar and PAN never leave the browser, yet you still get real, ranked lender offers.

Built for **SpectoV National Hackathon 2026, Track 2 (Web Development), challenge SNH-WD-03.**

> Demo video: _add link_ · Live: _add link_

## Results (sample applicant)

| | Traditional app | PrivacyGate |
|---|---|---|
| Data sent | 11.0 KB (profile + 2-page PDF statement) | **182 B** |
| Reduction | | **98.4%** |
| Raw PII transmitted | Aadhaar, PAN, phone, 24 UPI IDs, 12 account numbers… | **0** |
| Works offline | No | **Yes** (queued already minimized) |

## How it works

```
Form + statement ──► Sensitive-data classifier ──► Computation classifier ──► Policy engine
                     (schema + content scan,        (inputs, cost,             LOCAL / HYBRID / REMOTE
                      Verhoeff/Luhn checks)          server-only needs)        with logged reasons
                                                                                     │
        Local reconstruction ◄── Server (bucket match) ◄── Transformation pipeline ◄─┘
        exact eligibility + EMI    sees bands only          derive · generalize · tokenize · noise · redact
```

## WD-03 requirement mapping

| Requirement | Implementation |
|---|---|
| Sensitive-data classification | `client/src/privacy/classifier.js`: 4 tiers, schema + regex/checksum content scan (Aadhaar Verhoeff, card Luhn, PAN, IFSC, UPI, phone, account no.) |
| Local computation | `client/src/privacy/pdfStatement.js`: PDF statements parsed in-browser with pdf.js (lazy-loaded, password-protected PDFs unlocked locally); `client/src/workers/analyze.worker.js`: income/EMI/stability/savings analysis in a Web Worker |
| Remote computation | `server/index.js` `/api/eligibility`: lender-catalogue matching on bands; `/api/market-rates` |
| Automatic execution decisions | `client/src/privacy/policy.js`: per-computation LOCAL/HYBRID/REMOTE with reasons, device-aware |
| Data minimization | `client/src/privacy/transforms.js`: bands, HMAC pseudonym (device-only key), Laplace noise (ε=1), redaction; server enforces a strict schema and rejects PII |
| Results without raw-data transmission | `client/src/privacy/ranking.js`: server returns bucket candidates; exact eligibility and EMI computed locally |
| Restricted connectivity | `client/src/sw.js`: service worker precaches the whole app (incl. pdf.js), so it loads and parses PDFs with no network. `client/src/privacy/offlineQueue.js`: requests made offline **or that fail mid-flight** are queued in IndexedDB *already minimized*, survive reloads, and retry automatically |
| Data at rest | `client/src/privacy/vault.js`: optional "remember on this device", AES-256-GCM with a **non-extractable** key in IndexedDB; raw statements are never stored. The HMAC pseudonym key is non-extractable too |
| Proof | Privacy Ledger (`ledger.js`, fetch interceptor) + Server's-eye view with breach simulation |

## Run locally

Requires Node 22.5+ (uses built-in `node:sqlite`).

```bash
npm install
npm run dev        # API on :4000, app on http://localhost:5173
```

Click **Load sample** → **Sample PDF** → **Check eligibility privately**, then open **Server's-eye view**.

Sample files in `client/public/samples/`:

- `statement.pdf`: 2-page fictional bank statement
- `statement-locked.pdf`: the same, password-protected (password `ANAN1994`), to demo local unlocking
- `statement.csv`: the same data as CSV

Regenerate the PDF with `npm run sample:pdf -w client`.

## Tests

An end-to-end test drives real Chrome against the production build. It checks the service worker, offline load, offline PDF parsing, the persistent queue, auto-flush on reconnect, retry after a network failure, the encrypted vault, and that the server holds no raw identifiers.

```bash
npm run build && npm start      # terminal 1
npm run test:e2e                # terminal 2 → 18/18 passed
```

## Deploy (Render, free)

The repo includes a [`render.yaml`](render.yaml) blueprint: one Node web service that builds the React app and serves it from Express (same origin, so no CORS, and the CSP can lock `connect-src` to `'self'`).

1. Sign in at [render.com](https://render.com) with GitHub.
2. **New → Blueprint** → pick this repo → **Apply**.
3. Wait for the build (about 2–3 min). Your URL is `https://privacygate-xxxx.onrender.com`.

Notes:

- Free instances sleep after 15 min idle; the first request then takes ~30–50 s. Open the URL a minute before demoing.
- The demo database is on an ephemeral disk and resets on restart. That's by design: the server only holds minimized records.
- Production test locally: `npm run build && npm start` → http://localhost:4000

### Security headers

`Content-Security-Policy` with `connect-src 'self'`: the browser itself refuses to send data to any other origin, so even injected or third-party script cannot exfiltrate user data. Also `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff` and a restrictive `Permissions-Policy`.

## Tech stack

React 18 · Vite · Tailwind CSS · pdf.js · Web Workers · WebCrypto · Dexie (IndexedDB) · Workbox service worker · Node.js · Express · SQLite (`node:sqlite`) · Playwright (e2e)

## Roadmap

- Transformers.js NER for free-text PII
- OCR for scanned statements (tesseract.js)

All demo data (names, Aadhaar, PAN, accounts, lenders) is fictional.
