export const TIER_STYLE = {
  PUBLIC: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
  PERSONAL: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
  SENSITIVE: 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
  CRITICAL: 'bg-rose-500/15 text-rose-300 ring-rose-500/30',
};

export const MODE_STYLE = {
  LOCAL: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
  HYBRID: 'bg-violet-500/15 text-violet-300 ring-violet-500/30',
  REMOTE: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
};
export const MODE_ICON = { LOCAL: '■', HYBRID: '◧', REMOTE: '□' };

export function Pill({ className = '', children }) {
  return (
    <span className={`mono inline-flex shrink-0 items-center whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide ring-1 ${className}`}>
      {children}
    </span>
  );
}

export const TierBadge = ({ tier }) => <Pill className={TIER_STYLE[tier]}>{tier}</Pill>;
export const ModeBadge = ({ mode }) => <Pill className={MODE_STYLE[mode]}>{MODE_ICON[mode]} {mode}</Pill>;

export function Card({ title, subtitle, right, children, className = '' }) {
  return (
    <section className={`border border-zinc-800 bg-zinc-900/60 shadow-[0_0_18px_rgb(0_255_65/0.06)] ${className}`}>
      {(title || right) && (
        <header className="flex items-start justify-between gap-3 border-b border-dashed border-zinc-800 bg-zinc-950/60 px-4 py-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100"><span className="text-emerald-400">&gt; </span>{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-zinc-500">// {subtitle}</p>}
          </div>
          {right}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export const inr = (n) => (n == null || Number.isNaN(n) ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`);
export const fmtBytes = (b) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(2)} MB` : b >= 1024 ? `${(b / 1024).toFixed(1)} KB` : `${b} B`);
