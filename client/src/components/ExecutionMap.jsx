import { Card, ModeBadge, TierBadge } from './ui.jsx';

export default function ExecutionMap({ plan, values, device }) {
  const counts = plan.reduce((acc, p) => ({ ...acc, [p.mode]: (acc[p.mode] ?? 0) + 1 }), {});
  return (
    <Card
      id="execution"
      title="3 · Execution map"
      right={
        <div className="mono shrink-0 whitespace-nowrap text-right text-[10px] text-zinc-400">
          local:{counts.LOCAL ?? 0} hybrid:{counts.HYBRID ?? 0} remote:{counts.REMOTE ?? 0}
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
                  {p.queued && <span className="mono text-[11px] italic text-amber-300 opacity-60">queued</span>}
                  <ModeBadge mode={p.mode} />
                </div>
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-500">
                <TierBadge tier={p.inputTier} /> <span className="truncate" title={p.reason}>{p.reason}</span>
              </div>
              <div className={`mono mt-1 text-[11px] ${v ? 'text-zinc-200' : 'text-zinc-600'}`}>→ {v ?? 'not run yet'}</div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
