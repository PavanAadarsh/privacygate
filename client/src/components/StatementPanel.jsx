import { Card, TierBadge, inr, fmtBytes } from './ui.jsx';

export default function StatementPanel({ features, analyzing, error, fileInfo, onFile, onSample }) {
  return (
    <Card
      title="2 · Bank statement"
      subtitle="Parsed in a Web Worker on this device. Never uploaded."
      right={<TierBadge tier="CRITICAL" />}
    >
      <div className="flex flex-wrap gap-2">
        <label className="cursor-pointer rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-900 hover:bg-white">
          Upload CSV
          <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files[0] && onFile(e.target.files[0])} />
        </label>
        <button onClick={onSample} className="rounded-md bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700">
          Use sample statement
        </button>
      </div>

      {fileInfo && <p className="mono mt-2 text-[11px] text-zinc-500">{fileInfo.name} · {fmtBytes(fileInfo.bytes)} · stays in memory</p>}
      {analyzing && <p className="mt-3 text-xs text-zinc-400">Analysing locally…</p>}
      {error && <p className="mt-3 text-xs text-rose-300">{error}</p>}

      {features && (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2 text-xs">
            <Stat k="Avg monthly salary" v={inr(features.monthlyIncome)} />
            <Stat k="Income stability" v={`${features.stability} (CV ${features.incomeCv})`} />
            <Stat k="EMIs in statement" v={`${inr(features.statementEmi)}/mo`} />
            <Stat k="Savings rate" v={`${(features.savingsRate * 100).toFixed(1)}%`} />
            <Stat k="Bounced payments" v={features.bounces} />
            <Stat k="Analysed" v={`${features.rowsParsed} txns · ${features.ms} ms`} />
          </div>
          {Object.keys(features.pii).length > 0 && (
            <div className="rounded-md border border-rose-500/30 bg-rose-500/5 p-2.5">
              <p className="text-xs font-semibold text-rose-300">Sensitive data found inside the statement</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {Object.entries(features.pii).map(([type, n]) => (
                  <span key={type} className="mono rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-200">
                    {type} ×{n}
                  </span>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-zinc-400">A traditional app uploads all of this. PrivacyGate sends none of it.</p>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

const Stat = ({ k, v }) => (
  <div className="rounded-md bg-zinc-950 px-2.5 py-2">
    <div className="text-[10px] uppercase tracking-wide text-zinc-500">{k}</div>
    <div className="mono mt-0.5 text-zinc-100">{v}</div>
  </div>
);
