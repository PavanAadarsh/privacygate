import { useState } from 'react';
import { Card, TierBadge, inr, fmtBytes } from './ui.jsx';

export default function StatementPanel({ features, analyzing, error, fileInfo, onFile, onSample, lockedPdf, onPassword }) {
  const [password, setPassword] = useState('');
  const submitPassword = (e) => {
    e.preventDefault();
    onPassword(password);
    setPassword('');
  };

  return (
    <Card
      title="2 · Bank statement"
      subtitle="PDF or CSV, parsed on this device (pdf.js + Web Worker). Never uploaded."
      right={<TierBadge tier="CRITICAL" />}
    >
      <div className="flex flex-wrap gap-2">
        <label className="cursor-pointer bg-emerald-400 px-3 py-1.5 text-xs font-bold text-zinc-950 [text-shadow:none] hover:bg-emerald-300">
          Upload PDF / CSV
          <input
            type="file"
            accept=".pdf,application/pdf,.csv,text/csv"
            className="hidden"
            onChange={(e) => {
              if (e.target.files[0]) onFile(e.target.files[0]);
              e.target.value = '';
            }}
          />
        </label>
        <button onClick={() => onSample('pdf')} className="rounded-md bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700">
          Sample PDF
        </button>
        <button onClick={() => onSample('csv')} className="rounded-md bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700">
          Sample CSV
        </button>
      </div>

      {fileInfo && (
        <p className="mono mt-2 text-[11px] text-zinc-500">
          {fileInfo.name} · {fileInfo.kind}
          {fileInfo.pages ? ` · ${fileInfo.pages} pages` : ''} · {fmtBytes(fileInfo.bytes)} · stays in memory
        </p>
      )}

      {lockedPdf && (
        <form onSubmit={submitPassword} className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-2.5">
          <p className="text-xs text-amber-300">[locked] {lockedPdf.message}</p>
          <p className="mt-0.5 text-[11px] text-zinc-500">The password is used only in this browser to unlock the file.</p>
          <div className="mt-2 flex gap-2">
            <input
              type="password"
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Statement password"
              className="min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100"
            />
            <button className="bg-emerald-400 px-3 py-1.5 text-xs font-bold text-zinc-950 [text-shadow:none] hover:bg-emerald-300">Unlock</button>
          </div>
        </form>
      )}

      {analyzing && <p className="mt-3 text-xs text-zinc-400">Analysing locally…</p>}
      {error && <p className="mt-3 text-xs text-rose-300">{error}</p>}

      {features && !analyzing && (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2 text-xs">
            <Stat k="Avg monthly salary" v={inr(features.monthlyIncome)} />
            <Stat k="Income stability" v={`${features.stability} (CV ${features.incomeCv})`} />
            <Stat k="EMIs in statement" v={`${inr(features.statementEmi)}/mo`} />
            <Stat k="Savings rate" v={`${(features.savingsRate * 100).toFixed(1)}%`} />
            <Stat k="Bounced payments" v={features.bounces} />
            <Stat k="Analysed" v={`${features.rowsParsed} txns · ${features.ms} ms`} />
          </div>
          <p className="text-[11px] text-zinc-500">
            {features.monthsUsed ?? features.monthsCovered} full month{(features.monthsUsed ?? features.monthsCovered) === 1 ? '' : 's'} analysed
            {features.monthsTrimmed ? ` (${features.monthsTrimmed} partial month${features.monthsTrimmed > 1 ? 's' : ''} excluded)` : ''}
            {fileInfo?.reconciled ? ` · ${fileInfo.reconciled.matched}/${fileInfo.reconciled.total} rows match the bank’s running balance` : ''}
          </p>
          {(features.monthsUsed ?? features.monthsCovered) < 3 && (
            <p className="text-[11px] text-amber-300">Short statement: upload 3–6 months for a reliable stability grade.</p>
          )}
          {features.incomeSource && features.incomeSource !== 'salary-labelled credits' && (
            <p className="text-[11px] text-amber-300">Income estimated from the {features.incomeSource}.</p>
          )}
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
