// Tier and mode colours are text-only: the UI is flat, terminal-style.
export const TIER_STYLE = {
  PUBLIC: 'text-emerald-400',
  PERSONAL: 'text-sky-300',
  SENSITIVE: 'text-amber-300',
  CRITICAL: 'text-rose-300',
};

export const MODE_STYLE = {
  LOCAL: 'text-emerald-400',
  HYBRID: 'text-violet-300',
  REMOTE: 'text-sky-300',
};

// "Ghost" text: faded, italic, lowercase. Used for every coloured tag (tiers, modes, detections).
export const GHOST = 'italic lowercase opacity-60';

// Empty states and placeholders ("not run yet", "no records yet") all look the same.
export const EMPTY = 'text-[11px] italic text-zinc-500';

// Data-type tags read the same everywhere: UPI_ID / AI:PERSON -> "upi id" / "person".
export const tagName = (type) => String(type).replace(/^AI:/, '').replace(/_/g, ' ').toLowerCase();

// Tier names inside sentences match the ghost tags: "CRITICAL data" -> "critical data".
export const quietTiers = (s) => String(s).replace(/\b(PUBLIC|PERSONAL|SENSITIVE|CRITICAL)\b/g, (m) => m.toLowerCase());

export const BTN = 'border border-zinc-700 px-2.5 py-1 text-xs text-zinc-200 hover:border-emerald-400 hover:text-emerald-400';
export const BTN_PRIMARY = 'border border-emerald-400 bg-emerald-400 px-2.5 py-1 text-xs font-bold text-zinc-950 [text-shadow:none] hover:bg-zinc-950 hover:text-emerald-400';

export function Pill({ className = '', children }) {
  return <span className={`mono shrink-0 whitespace-nowrap text-[11px] ${GHOST} ${className}`}>{children}</span>;
}

export const TierBadge = ({ tier }) => <Pill className={TIER_STYLE[tier]}>{tier}</Pill>;
export const ModeBadge = ({ mode }) => <Pill className={MODE_STYLE[mode]}>[{mode}]</Pill>;

export function Card({ id, title, subtitle, right, children, className = '' }) {
  return (
    <section id={id} className={`border border-zinc-800 ${className}`}>
      {(title || right) && (
        <header className="flex items-start justify-between gap-3 border-b border-zinc-800 px-4 py-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100"><span className="text-emerald-400">&gt; </span>{title}</h2>
            {subtitle && <p className="mt-0.5 text-[11px] text-zinc-500">{subtitle}</p>}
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
