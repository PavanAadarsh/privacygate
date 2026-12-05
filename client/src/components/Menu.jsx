import { useEffect, useRef, useState } from 'react';

// Terminal-style menu: click an item or press its number key to jump to that section.
export const MENU = [
  ['profile', 'Applicant'],
  ['statement', 'Bank statement'],
  ['execution', 'Execution map'],
  ['sent', 'What gets sent'],
  ['offers', 'Your offers'],
  ['ledger', 'Privacy ledger'],
  ['server', "Server's-eye view"],
];

// The section being read: the last one whose top has passed a reading line a third of the way
// down the screen (below the sticky header). At the very bottom of the page, the last section on screen.
function sectionInView() {
  const headerBottom = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
  const line = headerBottom + (window.innerHeight - headerBottom) / 3;
  const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  let current = null;
  for (const [id] of MENU) {
    const el = document.getElementById(id);
    if (!el) continue;
    const top = el.getBoundingClientRect().top;
    if (top <= line || (atBottom && top < window.innerHeight)) current = id;
  }
  return current ?? 'profile';
}

export default function Menu({ tab, setTab, available }) {
  const [active, setActive] = useState('profile');
  // After a menu jump, keep the picked item highlighted until the user scrolls by themselves.
  const locked = useRef(false);

  const go = (id) => {
    if (!available.has(id)) return;
    if (id === 'server') {
      setTab('server');
      window.scrollTo({ top: 0 });
      return;
    }
    const switching = tab !== 'device';
    setTab('device');
    locked.current = true;
    setActive(id);
    const jump = () => {
      const el = document.getElementById(id);
      if (!el) return;
      // Land just below the sticky header, whose height changes when the menu wraps.
      const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - header - 12, behavior: 'smooth' });
      // Briefly outline the target, so a jump is visible even when the page barely moves.
      el.classList.remove('flash');
      void el.offsetWidth;
      el.classList.add('flash');
    };
    // Coming from the server view, wait for the device view to mount; otherwise scroll right away.
    if (switching) setTimeout(jump, 50);
    else jump();
  };

  // Follow the page as the user scrolls.
  useEffect(() => {
    if (tab !== 'device') return;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (locked.current) return;
      const id = sectionInView();
      if (id) setActive(id);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    const unlock = (e) => {
      if (e.type === 'keydown' && !/^(Arrow|Page|Home|End| )/.test(e.key)) return;
      locked.current = false;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    for (const ev of ['wheel', 'touchstart', 'mousedown', 'keydown']) window.addEventListener(ev, unlock, { passive: true });
    update();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      for (const ev of ['wheel', 'touchstart', 'mousedown', 'keydown']) window.removeEventListener(ev, unlock);
    };
  }, [tab]);

  // Other parts of the page (the header's ledger summary) can ask for a jump.
  useEffect(() => {
    const onJump = (e) => go(e.detail);
    window.addEventListener('pg-jump', onJump);
    return () => window.removeEventListener('pg-jump', onJump);
  });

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
    <nav aria-label="Sections" className="mx-auto flex max-w-5xl flex-wrap gap-x-1 gap-y-1 px-4 pb-2 text-xs">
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
