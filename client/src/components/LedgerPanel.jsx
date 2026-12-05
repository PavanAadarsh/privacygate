import { useEffect, useState } from 'react';
import { subscribe } from '../privacy/ledger.js';
import { Card, fmtBytes } from './ui.jsx';

function useLedger() {
  const [entries, setEntries] = useState([]);
  useEffect(() => subscribe(setEntries), []);
  // Queued or failed entries never reached the server; they are counted once actually sent.
  const counted = entries.filter((e) => e.status !== 'queued' && e.status !== 'failed');
  const sent = counted.reduce((a, e) => a + e.bytes, 0);
  const baseline = counted.reduce((a, e) => a + (e.baseline ?? e.bytes), 0);
  const reduction = baseline ? (1 - sent / baseline) * 100 : 0;
  const pii = entries.reduce((a, e) => a + e.piiDetected.length, 0);
  return { entries, sent, baseline, reduction, pii };
}

// One-line ledger in the header, so the running totals stay in view while scrolling.
export function LedgerSummary({ onOpen }) {
  const { sent, baseline, pii } = useLedger();
  return (
    <button onClick={onOpen} title="Open the privacy ledger (6)" className="mono text-[11px] text-zinc-500 hover:text-zinc-100">
      ledger: <span className="text-emerald-300">{fmtBytes(sent)}</span> sent
      {baseline > 0 && <> · <span className="text-rose-300 line-through">{fmtBytes(baseline)}</span></>}
      {' · '}
      <span className={pii ? 'text-rose-300' : 'text-emerald-300'}>{pii}</span> PII
    </button>
  );
}

export default function LedgerPanel() {
  const { entries, sent, baseline, reduction, pii } = useLedger();
  const [open, setOpen] = useState(null);

  return (
    <Card id="ledger" className="min-h-[calc(100vh-9rem)]" title="6 · Privacy ledger" subtitle="Every request that leaves this browser, intercepted">
      {entries.length === 0 && (
        <p className="mb-3 border border-amber-500/40 px-3 py-2 text-xs text-amber-300">
          Nothing has left this browser yet. Load an applicant (1) and a bank statement (2), then press
          <span className="whitespace-nowrap"> $ Check eligibility privately</span>: these four numbers fill in from the requests it sends.
          The ledger covers this visit only, so it starts empty after a page refresh.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Big label="Traditional app would send" value={baseline ? fmtBytes(baseline) : '—'} tone="text-rose-300" />
        <Big label="PrivacyGate sent" value={entries.length ? fmtBytes(sent) : '—'} tone="text-emerald-300" />
        <Big label="Data reduction" value={baseline ? `${reduction.toFixed(1)}%` : '—'} tone="text-zinc-100" />
        <Big label="Raw PII transmitted" value={entries.length ? pii : '—'} tone={pii ? 'text-rose-300' : 'text-emerald-300'} />
      </div>

      <ul className="mt-3 space-y-1.5">
        {entries.map((e) => (
          <li key={e.id} className="border border-zinc-800">
            <button onClick={() => setOpen(open === e.id ? null : e.id)} className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left">
              <span className="min-w-0">
                <span className="mono block truncate text-[11px] text-zinc-200">
                  {e.method} {e.url}
                </span>
                <span className="text-[11px] text-zinc-500">
                  {e.at} · {e.label} · {e.status}
                </span>
              </span>
              <span className="mono shrink-0 text-right text-[11px]">
                <span className="text-emerald-300">{fmtBytes(e.bytes)}</span>
                {e.baseline != null && <span className="block text-rose-300/80 line-through">{fmtBytes(e.baseline)}</span>}
              </span>
            </button>
            {open === e.id && (
              <pre className="mono max-h-52 overflow-auto border-t border-zinc-800 p-2.5 text-[11px] text-zinc-300">
                {e.body ? JSON.stringify(JSON.parse(e.body), null, 2) : '(no body: no user data)'}
              </pre>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

const Big = ({ label, value, tone }) => (
  <div className="py-1">
    <div className="text-[11px] uppercase tracking-wide text-zinc-500">{label}</div>
    <div className={`mono mt-0.5 text-lg font-semibold ${tone}`}>{value}</div>
  </div>
);
