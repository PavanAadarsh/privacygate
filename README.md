# 🔒 PrivacyGate

**Your data stays home. Only the answer travels.**

A browser-first architecture where sensitive computation happens on the user's device and the server receives only the minimum representation it needs. Demonstrated as a loan pre-eligibility app: your bank statement, Aadhaar and PAN never leave the browser, yet you still get real, ranked lender offers.

Built for **SpectoV National Hackathon 2026, Track 2 (Web Development), challenge SNH-WD-03.**

> **Live:** https://privacygate.onrender.com · Demo video: https://youtu.be/a86FfRnsMG8 · Deck: https://drive.google.com/drive/folders/1_cptWJw8lIBhdFy9K1npwTRZAezin0rn?usp=sharing

## Results (sample applicant)

| | Traditional app | PrivacyGate |
|---|---|---|
| Data sent | 11.1 KB (profile + 2-page PDF statement) | **210 B** (10 coarse fields) |
| Reduction | | **98.2%** |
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
| Sensitive-data classification | `client/src/privacy/classifier.js`: 4 tiers from three signals: field schema, deterministic patterns with checksums (Aadhaar Verhoeff, card Luhn, PAN, IFSC, UPI, phone, account no.), and an **on-device AI model** (`client/src/workers/ner.worker.js`: Transformers.js, `bert-small-pii-detection`, Apache-2.0, 29 MB) that finds people, places, organisations and religious/political groups in free text. Health-related text is flagged as special-category data |
| Local computation | `client/src/privacy/pdfStatement.js`: PDF statements parsed in-browser with pdf.js (lazy-loaded, password-protected PDFs unlocked locally); `client/src/workers/analyze.worker.js`: income/EMI/stability/savings analysis in a Web Worker |
| Remote computation | `server/index.js` `/api/eligibility`: lender-catalogue matching on bands; `/api/market-rates` |
| Automatic execution decisions | `client/src/privacy/policy.js`: per-computation LOCAL/HYBRID/REMOTE with reasons, device-aware |
| Data minimization | `client/src/privacy/transforms.js`: bands, HMAC pseudonym (device-only key), Laplace noise (ε=1, drawn once per statement so repeated requests can't be averaged), redaction; free-text loan purpose → category only (e.g. `medical`); server enforces a strict schema and rejects PII |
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

`npm test` runs parser and PII-pattern unit tests (no browser): synthetic reproductions of real bank layouts, including serial-number columns, narrations wrapped above and below the amount row, separate Withdrawal/Deposit columns and page footers, plus the rule that a 12-digit UPI reference is not mistaken for Aadhaar. The column-aware parser was validated against a real 27-page bank statement (403/403 transactions, 70/70 deposits, 401/403 rows matching the bank's running balance; the 2 others are a same-day reversal printed out of order). That statement is not in the repo.

An end-to-end test drives real Chrome against the production build. It checks the service worker, offline load, offline PDF parsing, the persistent queue, auto-flush on reconnect, retry after a network failure, the encrypted vault, and that the server holds no raw identifiers.

```bash
npm run build && npm start      # terminal 1
npm run test:e2e                # terminal 2 → offline 18/18, AI 14/14
```

The AI suite checks that the model loads in the browser, detects names/places/organisations in free text, that only the purpose *category* reaches the server, and that the page makes **zero requests to any third-party origin**.

### The AI model never touches a third party

`npm run dev` / `npm run build` run `client/scripts/fetch-model.mjs` first, which downloads the model (29 MB) and copies the ONNX Runtime WebAssembly (21 MB) into `client/public/` (git-ignored). The app serves both from its own origin, so `connect-src 'self'` stays intact, and the service worker caches them after first use so detection also works offline. CSP allows `'wasm-unsafe-eval'` (WebAssembly only, no JS `eval`).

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

React 18 · Vite · Tailwind CSS · Transformers.js + ONNX Runtime Web · pdf.js · Web Workers · WebCrypto · Dexie (IndexedDB) · Workbox service worker · Node.js · Express · SQLite (`node:sqlite`) · Playwright (e2e)

## Roadmap

- OCR for scanned statements (tesseract.js)

All demo data (names, Aadhaar, PAN, accounts, lenders) is fictional.
