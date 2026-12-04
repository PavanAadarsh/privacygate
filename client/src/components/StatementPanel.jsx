import { useState } from 'react';
import { Card, TierBadge, inr, fmtBytes, BTN, BTN_PRIMARY, GHOST, EMPTY, tagName } from './ui.jsx';

export default function StatementPanel({ features, analyzing, error, fileInfo, onFile, onSample, lockedPdf, onPassword }) {
  const [password, setPassword] = useState('');
  const submitPassword = (e) => {
    e.preventDefault();
    onPassword(password);
    setPassword('');
  };

  return (
    <Card
      id="statement"
      title="2 · Bank statement"
      right={<TierBadge tier="CRITICAL" />}
    >
      <div className="flex flex-wrap gap-2">
        <label className={`cursor-pointer ${BTN_PRIMARY}`}>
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
        <button onClick={() => onSample('pdf')} className={BTN}>
          Sample PDF
        </button>
        <button onClick={() => onSample('csv')} className={BTN}>
          Sample CSV
        </button>
      </div>

      {fileInfo && (
        <p className="mono mt-2 text-[11px] text-zinc-500">
          {fileInfo.name} · {fileInfo.kind}
          {fileInfo.pages ? ` · ${fileInfo.pages} pages` : ''} · {fmtBytes(fileInfo.bytes)}
        </p>
      )}

      {lockedPdf && (
        <form onSubmit={submitPassword} className="mt-3 border border-amber-500/40 p-2.5">
          <p className="text-xs text-amber-300">{lockedPdf.message}</p>
          <div className="mt-2 flex gap-2">
            <input
              type="password"
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Statement password"
              className="min-w-0 flex-1 border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100"
            />
            <button className={BTN_PRIMARY}>Unlock</button>
          </div>
        </form>
      )}

      {analyzing && <p className={`mt-3 ${EMPTY}`}>Analysing on this device…</p>}
      {error && <p className="mt-3 text-xs text-rose-300">{error}</p>}

      {features && !analyzing && (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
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
            <div>
              <p className="text-xs text-rose-300">Sensitive data in the statement (kept on this device)</p>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                {Object.entries(features.pii).map(([type, n]) => (
                  <span key={type} className={`mono text-[11px] text-rose-300 ${GHOST}`}>
                    {tagName(type)} ×{n}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

const Stat = ({ k, v }) => (
  <div>
    <div className="text-[11px] uppercase tracking-wide text-zinc-500">{k}</div>
    <div className="mono mt-0.5 text-zinc-100">{v}</div>
  </div>
);
