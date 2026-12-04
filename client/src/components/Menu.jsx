import { useEffect, useState } from 'react';

// Terminal-style menu: click an item or press its number key to jump to that section.
export const MENU = [
  ['profile', 'Applicant'],
  ['statement', 'Statement'],
  ['execution', 'Execution'],
  ['sent', 'What gets sent'],
  ['offers', 'Offers'],
  ['ledger', 'Ledger'],
  ['server', "Server's-eye view"],
];

export default function Menu({ tab, setTab, available }) {
  const [active, setActive] = useState('profile');

  const go = (id) => {
    if (!available.has(id)) return;
    if (id === 'server') {
      setTab('server');
      window.scrollTo({ top: 0 });
      return;
    }
    setTab('device');
    // Wait a frame so the device view is mounted before scrolling to the section.
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    setActive(id);
  };

  // Number keys 1-7 jump to sections, unless the user is typing in a field.
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const item = MENU[Number(e.key) - 1];
      if (item) go(item[0]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const current = tab === 'server' ? 'server' : active;
  return (
    <nav aria-label="Sections" className="mx-auto flex max-w-7xl flex-wrap gap-x-1 gap-y-1 px-4 pb-2 text-xs">
      {MENU.map(([id, label], i) => {
        const on = current === id;
        const enabled = available.has(id);
        return (
          <button
            key={id}
            onClick={() => go(id)}
            disabled={!enabled}
            aria-current={on ? 'true' : undefined}
            title={enabled ? `Press ${i + 1}` : 'Available after an eligibility check'}
            className={`px-2 py-1 ${
              on
                ? 'bg-zinc-100 text-zinc-950 [text-shadow:none]'
                : enabled
                  ? 'text-zinc-300 hover:bg-zinc-900 hover:text-zinc-100'
                  : 'cursor-not-allowed text-zinc-700'
            }`}
          >
            <span className={on ? '' : 'text-zinc-500'}>{i + 1}</span> {label}
          </button>
        );
      })}
    </nav>
  );
}
