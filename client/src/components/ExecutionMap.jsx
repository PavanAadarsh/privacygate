import { Card, ModeBadge, TierBadge, Pill, MODE_STYLE, EMPTY, quietTiers } from './ui.jsx';

export default function ExecutionMap({ plan, values }) {
  const counts = plan.reduce((acc, p) => ({ ...acc, [p.mode]: (acc[p.mode] ?? 0) + 1 }), {});
  return (
    <Card
      id="execution"
      title="3 · Execution map"
      right={
        <div className="flex shrink-0 gap-3">
          {['LOCAL', 'HYBRID', 'REMOTE'].map((m) => (
            <Pill key={m} className={MODE_STYLE[m]}>{counts[m] ?? 0} {m}</Pill>
          ))}
        </div>
      }
    >
      <ol className="divide-y divide-zinc-800/70">
        {plan.map((p) => {
          const v = values[p.id];
          return (
            <li key={p.id} className="py-2 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-100">{p.label}</span>
                <div className="flex items-center gap-1.5">
                  {p.queued && <Pill className="text-amber-300">queued</Pill>}
                  <ModeBadge mode={p.mode} />
                </div>
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-500">
                <TierBadge tier={p.inputTier} /> <span className="truncate" title={quietTiers(p.reason)}>{quietTiers(p.reason)}</span>
              </div>
              {v ? <div className="mono mt-1 text-[11px] text-zinc-200">→ {v}</div> : <div className={`mt-1 ${EMPTY}`}>not run yet</div>}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
