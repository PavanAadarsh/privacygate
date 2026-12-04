import { maskValue } from '../privacy/classifier.js';
import { Card, inr } from './ui.jsx';

const METHOD_STYLE = {
  tokenize: 'text-violet-300',
  generalize: 'text-sky-300',
  'derive + generalize': 'text-sky-300',
  'noise + round': 'text-amber-300',
  redact: 'text-rose-300',
};

export function TransformTrail({ trail }) {
  if (!trail) return null;
  return (
    <Card title="4 · Transformation trail" subtitle="Exact value (stays here) → what is sent">
      <table className="w-full text-[11px]">
        <tbody>
          {trail.map((t) => (
            <tr key={t.field} className="border-t border-zinc-800 first:border-0">
              <td className="py-1.5 pr-2 text-zinc-400">{t.field}</td>
              <td className="mono py-1.5 pr-2 text-zinc-500">{maskValue(t.from ?? '')}</td>
              <td className="mono py-1.5 pr-2 text-zinc-100">{t.to == null ? '∅' : String(t.to)}</td>
              <td className={`py-1.5 ${METHOD_STYLE[t.method] ?? 'text-zinc-300'}`} title={t.note}>{t.method}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

export function Offers({ result }) {
  if (!result) return null;
  const eligible = result.ranked.filter((o) => o.eligible).length;
  return (
    <Card
      title="5 · Your offers"
      subtitle={`Server returned ${result.ranked.length} candidates for bucket “${result.bucket}”. Exact fit computed here: ${eligible} eligible.`}
    >
      <ul className="space-y-2">
        {result.ranked.map((o, i) => (
          <li
            key={o.id}
            className={`rounded-md border p-2.5 ${o.eligible ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-zinc-800 bg-zinc-950 opacity-60'}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-100">
                {o.eligible && i === 0 && '* '}
                {o.lender} · {o.product}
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
      <p className="mt-2 text-[11px] text-zinc-500">The server never learns which offer fits you.</p>
    </Card>
  );
}
