import { maskValue } from '../privacy/classifier.js';
import { Card, Pill, inr, GHOST, EMPTY } from './ui.jsx';

const METHOD_STYLE = {
  tokenize: 'text-violet-300',
  generalize: 'text-sky-300',
  'derive + generalize': 'text-sky-300',
  'noise + round': 'text-amber-300',
  redact: 'text-rose-300',
};

export function TransformTrail({ trail }) {
  return (
    <Card id="sent" title="4 · What gets sent">
      {!trail && <p className={EMPTY}>Run an eligibility check to see each value next to what is actually sent</p>}
      {trail && <div className="overflow-x-auto"><table className="w-full text-[11px]">
        <tbody>
          {trail.map((t) => (
            <tr key={t.field} className="border-t border-zinc-800 first:border-0">
              <td className="whitespace-nowrap py-1.5 pr-2 text-zinc-400">{t.field}</td>
              <td className="mono py-1.5 pr-2 text-zinc-500"><span className="block max-w-[5rem] truncate" title="Masked here; the real value never leaves this device">{maskValue(t.from ?? '')}</span></td>
              <td className="mono whitespace-nowrap py-1.5 pr-2 text-zinc-100">{t.to == null ? '∅' : String(t.to)}</td>
              <td className={`py-1.5 ${GHOST} ${METHOD_STYLE[t.method] ?? 'text-zinc-300'}`} title={t.note}>{t.method}</td>
            </tr>
          ))}
        </tbody>
      </table></div>}
    </Card>
  );
}

export function Offers({ result }) {
  if (!result) {
    return (
      <Card id="offers" title="5 · Your offers">
        <p className={EMPTY}>Run an eligibility check to see matching offers</p>
      </Card>
    );
  }
  const eligible = result.ranked.filter((o) => o.eligible).length;
  return (
    <Card
      id="offers"
      title="5 · Your offers"
      subtitle={`${eligible} of ${result.ranked.length} eligible · ranked on this device`}
    >
      <ul className="divide-y divide-zinc-800/70">
        {result.ranked.map((o, i) => (
          <li
            key={o.id}
            className={`py-2 first:pt-0 last:pb-0 ${o.eligible ? '' : 'opacity-50'}`}
          >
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
    </Card>
  );
}
