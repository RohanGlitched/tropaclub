'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { sectionOf, type Section } from '@/lib/nav';
import { openPanel } from '@/lib/nav-store';
import { Icon } from './icons';
import { preloadPanels } from './NavHost';

export interface HeaderLink {
  label: string;
  href: string;
  section: Section;
  className?: string;
  ext?: boolean;
  /** A shorter label for phones. */
  short?: string;
  /** In the More menu at the widths where the header hides this link: 'xl' (under 1180 px), 'wide' (641 to 900 px), 'wide-all' (900 px and under). */
  more?: 'xl' | 'wide' | 'wide-all';
}

/**
 * "More": the links the header has no room for at this width. Each item carries the width class of
 * its header link inverted (globals.css), so a link is never in both places; Stats lives only here.
 */
function MoreMenu({ links, here }: { links: HeaderLink[]; here: Section | null }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [path]);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const d = ref.current;
      if (d?.open && !d.contains(e.target as Node)) d.open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      const d = ref.current;
      if (e.key === 'Escape' && d?.open) {
        d.open = false;
        d.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  type Item = Omit<HeaderLink, 'more'> & { more: string };
  const items: Item[] = [...links.filter((l) => !!l.more).map((l) => ({ ...l, more: l.more! })), { label: 'Stats', href: '/stats', section: 'stats', more: 'always' }];
  return (
    <details className="nav-more" ref={ref}>
      <summary aria-label="More pages">
        More
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false"><path d="M2.5 4.5L6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </summary>
      <ul className="nav-more-list">
        {items.map((l) => (
          <li key={l.label} className={`nav-more-${l.more}`}>
            {l.ext ? <a href={l.href} rel="noopener">{l.label}</a> : <Link href={l.href} aria-current={here === l.section ? 'page' : undefined}>{l.label}</Link>}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The main header links, with the current section marked (aria-current plus a visible bar), and More for the ones that do not fit. */
export function HeaderNav({ links }: { links: HeaderLink[] }) {
  const here = sectionOf(usePathname());
  return (
    <nav aria-label="Main">
      {links.map((l) =>
        l.ext ? (
          <a key={l.label} href={l.href} className={l.className} rel="noopener">{l.label}</a>
        ) : (
          <Link key={l.label} href={l.href} className={l.className} aria-current={here === l.section ? 'page' : undefined} aria-label={l.short ? l.label : undefined}>
            {l.short ? (
              <>
                <span className="nav-long" aria-hidden="true">{l.label}</span>
                <span className="nav-short" aria-hidden="true">{l.short}</span>
              </>
            ) : (
              l.label
            )}
          </Link>
        ),
      )}
      <MoreMenu links={links} here={here} />
    </nav>
  );
}

const HINT_KEY = 'tc-map-hint-v1';

/** Quick jump and the stadium map, in the header. Text on wide screens, icons on phones. */
export function HeaderTools() {
  // "Ctrl K" for everyone at first paint; Apple keyboards get "⌘K" once the browser says so
  const [keys, setKeys] = useState('Ctrl K');
  // first visit only: a small "New" card under the Map button, then never again in this browser
  const [hint, setHint] = useState(false);
  useEffect(() => {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    if (/mac|iphone|ipad|ipod/i.test(nav.userAgentData?.platform || nav.platform || nav.userAgent)) setKeys('⌘K');
  }, []);
  useEffect(() => {
    let seen = true;
    try {
      seen = localStorage.getItem(HINT_KEY) === '1';
      if (!seen) localStorage.setItem(HINT_KEY, '1');
    } catch {
      seen = true; // no storage: no way to show it only once, so do not show it at all
    }
    if (seen) return;
    const show = setTimeout(() => setHint(true), 900);
    const hide = setTimeout(() => setHint(false), 12000);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, []);
  const openMap = (el: HTMLElement) => {
    setHint(false);
    openPanel('map', el);
  };
  return (
    <>
      <button type="button" className="nav-tool nav-tool-jump" onClick={(e) => openPanel('jump', e.currentTarget)} onPointerEnter={() => preloadPanels('jump')} onFocus={() => preloadPanels('jump')} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K /" aria-label="Jump to a page, ground or wallet">
        <Icon name="search" />
        <span className="nav-tool-text" aria-hidden="true">Jump to</span>
        <kbd className="nav-tool-kbd" aria-hidden="true" suppressHydrationWarning>{keys}</kbd>
      </button>
      <span className="nav-map-wrap">
        <button type="button" className="nav-tool nav-tool-map" data-hint={hint ? '' : undefined} onClick={(e) => openMap(e.currentTarget)} onPointerEnter={() => preloadPanels('map')} onFocus={() => preloadPanels('map')} aria-haspopup="dialog" aria-label="Map: every page of the site on one plan">
          <svg className="nav-tool-pennant" viewBox="0 0 42 53" width="15" height="19" aria-hidden="true" focusable="false">
            <path d="M1 1H41V51L21 34L1 51Z" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
            <path d="M1 14H41V26H1Z" fill="currentColor" />
          </svg>
          <span className="nav-tool-text" aria-hidden="true">Map</span>
        </button>
        {hint && (
          <span className="map-hint" role="status">
            <b>New:</b> a map of the whole site.
            <button type="button" className="map-hint-x" onClick={() => setHint(false)} aria-label="Dismiss">×</button>
          </span>
        )}
      </span>
    </>
  );
}
