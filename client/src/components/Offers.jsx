import { maskValue } from '../privacy/classifier.js';
import { Card, Pill, inr, fmtBytes, GHOST, EMPTY } from './ui.jsx';

const METHOD_STYLE = {
  tokenize: 'text-violet-300',
  generalize: 'text-sky-300',
  derive: 'text-sky-300',
  'derive + generalize': 'text-sky-300',
  'noise + round': 'text-amber-300',
  redact: 'text-rose-300',
};

// Shown before there is enough data for a live preview: what each value will turn into.
const RULES = [
  ['pan', 'keyed hash (pseudonym)', 'tokenize'],
  ['monthlyIncome', 'income band', 'generalize'],
  ['foir', 'EMI-to-income band', 'derive + generalize'],
  ['dob', 'age band', 'derive + generalize'],
  ['loanAmount', 'loan band', 'generalize'],
  ['pincode', 'postal zone', 'generalize'],
  ['purpose', 'category', 'derive'],
  ['savingsRate', 'noisy, rounded rate', 'noise + round'],
  ['name, aadhaar, phone, email, address, employer', 'not sent', 'redact'],
  ['bank statement', 'not sent', 'redact'],
];

const byteSize = (s) => new Blob([s]).size;

export function TransformTrail({ preview, sent, baseline, missing }) {
  const payloadBytes = preview ? byteSize(JSON.stringify(preview.payload)) : 0;
  const isSent = sent && preview && JSON.stringify(sent.payload) === JSON.stringify(preview.payload);
  const status = !preview ? null : isSent ? 'sent with your last check' : 'preview · nothing is sent until you press check';

  return (
    <Card id="sent" title="4 · What gets sent" subtitle="Every value next to what the server actually receives" right={status && <Pill className={isSent ? 'text-emerald-400' : 'text-amber-300'}>{status}</Pill>}>
      {!preview ? (
        <>
          <p className={EMPTY}>Live preview appears once you add {missing.join(', ')}. Until then, the rules:</p>
          <table className="mt-2 w-full text-[11px]">
            <tbody>
              {RULES.map(([field, to, method]) => (
                <tr key={field} className="border-t border-zinc-800 first:border-0">
                  <td className="py-1.5 pr-2 text-zinc-400">{field}</td>
                  <td className="py-1.5 pr-2 text-zinc-100">→ {to}</td>
                  <td className={`whitespace-nowrap py-1.5 ${GHOST} ${METHOD_STYLE[method]}`}>{method}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-3 gap-2">
            <Stat k="Server receives" v={`${Object.keys(preview.payload).length} fields`} />
            <Stat k="Size" v={`${fmtBytes(payloadBytes)}`} sub={baseline ? `instead of ${fmtBytes(baseline)}` : null} />
            <Stat k="Identifiers" v="0" tone="text-emerald-300" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead className="text-zinc-500">
                <tr>
                  <th className="pb-1 pr-2 text-left font-normal">field</th>
                  <th className="pb-1 pr-2 text-left font-normal">on this device</th>
                  <th className="pb-1 pr-2 text-left font-normal">sent</th>
                  <th className="pb-1 text-left font-normal">how</th>
                </tr>
              </thead>
              <tbody>
                {preview.trail.map((t) => (
                  <tr key={t.field} className="border-t border-zinc-800">
                    <td className="whitespace-nowrap py-1.5 pr-2 text-zinc-400">{t.field}</td>
                    <td className="mono py-1.5 pr-2 text-zinc-500">
                      <span className="block max-w-[9rem] truncate" title="Masked here; the real value never leaves this device">{maskValue(String(t.from ?? ''))}</span>
                    </td>
                    <td className="mono whitespace-nowrap py-1.5 pr-2 text-zinc-100">{t.to == null ? '∅ not sent' : String(t.to)}</td>
                    <td className={`whitespace-nowrap py-1.5 ${GHOST} ${METHOD_STYLE[t.method] ?? 'text-zinc-300'}`} title={t.note}>{t.method}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[11px] text-zinc-500">Exact request body:</p>
          <pre className="mono mt-1 overflow-x-auto border border-zinc-800 p-2.5 text-[11px] text-zinc-200">{JSON.stringify(preview.payload, null, 2)}</pre>
        </>
      )}
    </Card>
  );
}

export function Offers({ result, inputs }) {
  const eligible = result?.ranked.filter((o) => o.eligible).length;
  return (
    <Card
      id="offers"
      title="5 · Your offers"
      subtitle={result ? `${eligible} of ${result.ranked.length} eligible · ranked on this device` : 'Ranked on this device with numbers the server never sees'}
    >
      {!result && (
        <ol className="mb-3 space-y-1 text-[11px] text-zinc-400">
          <li>1. The server gets only the banded profile from section 4 and returns the lender rules for that band.</li>
          <li>2. This device works out the EMI and EMI-to-income ratio for each lender using your exact numbers below.</li>
          <li>3. Offers are ranked here, so the server never learns which one you pick.</li>
        </ol>
      )}
      {result && (
        <ul className="mb-3 divide-y divide-zinc-800/70">
          {result.ranked.map((o, i) => (
            <li key={o.id} className={`py-2 first:pt-0 ${o.eligible ? '' : 'opacity-50'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                  {o.lender} · {o.product}
                  {o.eligible && i === 0 && <Pill className="text-emerald-400">best match</Pill>}
                </span>
                <span className="mono text-xs text-zinc-200">{o.rate}%</span>
              </div>
              {o.eligible ? (
                <p className="mono mt-1 text-[11px] text-emerald-300">
                  EMI {inr(o.emi)} × {o.months} mo · FOIR after loan {(o.foirAfter * 100).toFixed(0)}%
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-zinc-500">Not eligible: {o.reasons.join('; ')}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="border-t border-zinc-800 pt-3">
        <p className="mb-2 text-[11px] text-zinc-500">Ranking inputs · stay on this device</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          <Stat k="Income" v={inr(inputs.monthlyIncome)} sub="per month" />
          <Stat k="EMIs" v={inr(inputs.obligations)} sub="per month" />
          <Stat k="FOIR" v={inputs.foir == null ? '—' : `${(inputs.foir * 100).toFixed(1)}%`} />
          <Stat k="Age" v={inputs.age ?? '—'} />
          <Stat k="Loan" v={inputs.loanAmount ? inr(Number(inputs.loanAmount)) : '—'} />
          <Stat k="Tenure" v={inputs.tenure ? `${inputs.tenure} mo` : '—'} />
        </div>
      </div>
    </Card>
  );
}

const Stat = ({ k, v, sub, tone = 'text-zinc-100' }) => (
  <div className="min-w-0">
    <div className="text-[11px] uppercase tracking-wide text-zinc-500">{k}</div>
    <div className={`mono mt-0.5 truncate text-sm font-semibold ${tone}`}>{v}</div>
    {sub && <div className="text-[10px] text-zinc-600">{sub}</div>}
  </div>
);
