# 🔒 PrivacyGate

**Your data stays home. Only the answer travels.**

A browser-first architecture where sensitive computation happens on the user's device and the server receives only the minimum representation it needs. Demonstrated as a loan pre-eligibility app: your bank statement, Aadhaar and PAN never leave the browser, yet you still get real, ranked lender offers.

Built for **SpectoV National Hackathon 2026, Track 2 (Web Development), challenge SNH-WD-03.**

> Demo video: _add link_ · Live: _add link_

## Results (sample applicant)

| | Traditional app | PrivacyGate |
|---|---|---|
| Data sent | 4.2 KB (profile + full statement) | **182 B** |
| Reduction | | **95.8%** |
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
| Local computation | `client/src/workers/analyze.worker.js`: statement parsing and income/EMI/stability/savings analysis in a Web Worker |
| Remote computation | `server/index.js` `/api/eligibility`: lender-catalogue matching on bands; `/api/market-rates` |
| Automatic execution decisions | `client/src/privacy/policy.js`: per-computation LOCAL/HYBRID/REMOTE with reasons, device-aware |
| Data minimization | `client/src/privacy/transforms.js`: bands, HMAC pseudonym (device-only key), Laplace noise (ε=1), redaction; server enforces a strict schema and rejects PII |
| Results without raw-data transmission | `client/src/privacy/ranking.js`: server returns bucket candidates; exact eligibility and EMI computed locally |
| Restricted connectivity | `client/src/privacy/offlineQueue.js`: minimized jobs queued offline, flushed on reconnect |
| Proof | Privacy Ledger (`ledger.js`, fetch interceptor) + Server's-eye view with breach simulation |

## Run locally

Requires Node 22.5+ (uses built-in `node:sqlite`).

```bash
npm install
npm run dev        # API on :4000, app on http://localhost:5173
```

Click **Load sample** → **Use sample statement** → **Check eligibility privately**, then open **Server's-eye view**.

## Tech stack

React 18 · Vite · Tailwind CSS · Web Workers · WebCrypto · Node.js · Express · SQLite (`node:sqlite`)

## Roadmap

- PDF statements via pdf.js (+ tesseract.js OCR)
- Transformers.js NER for free-text PII
- Dexie/IndexedDB + Workbox service worker for full offline-first
- Encrypted local vault (AES-GCM)

All demo data (names, Aadhaar, PAN, accounts, lenders) is fictional.
