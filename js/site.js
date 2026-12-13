// Shared UI for all pages: smooth scrolling, mobile menu and page transitions.
import { onFrame } from './ticker.js';
import { SITE } from './data.js';
import { initTheme } from './theme.js';

// Smooth, inertial wheel scrolling (Lenis), ticked from the shared frame loop. Touch keeps native scrolling,
// reduced-motion users get plain scrolling, and a failed load just leaves native scrolling in place.
let lenis = null;
// inside the admin panel's editor frame (or with ?edit): every page loads the in-page editor; no smooth scrolling or
// page fades there, so typing, the caret and page-to-page navigation behave plainly
export const EDITING = window.name === 'psk-edit' || /[?&]edit(&|=|$)/.test(location.search);
const inputSubs = [], readySubs = [];
// main.js: the scroll story's auto-centre needs the smooth scroller and every wheel/touch input
export function onLenis(fn) { if (lenis) fn(lenis); else readySubs.push(fn); }
export function onScrollInput(fn) { inputSubs.push(fn); }
async function smoothScroll() {
  if (EDITING || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try {
    const { default: Lenis } = await import('../vendor/lenis/lenis.mjs')   // Lenis 1.3.26 (MIT), served from this site;
    lenis = new Lenis({
      autoRaf: false, lerp: 0.085, anchors: { offset: -80 },
      // Igloo caps how far the target may run ahead of what you see (a hard flick can't fling the story away)
      // and lets a new wheel turn take over a glide from where it is, not from where the glide was heading
      virtualScroll: (d) => {
        for (const fn of inputSubs) fn(d);
        const ahead = lenis.targetScroll - lenis.animatedScroll, cap = innerHeight * 0.7;
        if (Math.sign(d.deltaY) === Math.sign(ahead) && Math.abs(ahead) > cap) d.deltaY *= Math.max(0, 1 - (Math.abs(ahead) - cap) / cap);
        return true;
      },
    });
    onFrame((t) => lenis.raf(t), true);
    for (const fn of readySubs) fn(lenis);
  } catch { /* native scrolling */ }
}

export function scrollToTarget(selector) {
  if (lenis) lenis.scrollTo(selector, { offset: -80 });
  else document.querySelector(selector)?.scrollIntoView({ behavior: 'smooth' });
}

export function leaveTo(href) {
  const t = document.getElementById('transition');
  if (!t || EDITING || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { location.href = href; return; }
  t.classList.add('is-leaving');
  setTimeout(() => { location.href = href; }, 380);
}

// Airbnb and Trustpilot only appear once their links are filled in (SITE in js/data.js)
function outboundLinks() {
  document.querySelectorAll('[data-airbnb-menu]').forEach((a) => { if (SITE.airbnb) { a.href = SITE.airbnb; a.target = '_blank'; a.rel = 'noopener'; } });
  for (const [sel, url] of [['[data-airbnb]', SITE.airbnb], ['[data-trustpilot]', SITE.trustpilot]]) {
    document.querySelectorAll(sel).forEach((a) => { if (url) { a.href = url; a.hidden = false; } });
  }
}

export function initSite() {
  if (EDITING) import('./edit.js').then((m) => m.startEditing());
  smoothScroll();
  outboundLinks();
  initTheme();
  const body = document.body;
  const loaded = () => body.classList.add('is-loaded');
  requestAnimationFrame(() => requestAnimationFrame(loaded));
  setTimeout(loaded, 400); // in case rAF is throttled (background tab)
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) document.getElementById('transition')?.classList.remove('is-leaving');
  });

  // mobile menu
  const btn = document.getElementById('menu-btn');
  const setMenu = (open) => {
    body.classList.toggle('menu-open', open);
    btn?.setAttribute('aria-expanded', String(open));
    btn?.setAttribute('aria-label', open ? 'Luk menu' : 'Åbn menu');
  };
  btn?.addEventListener('click', () => setMenu(!body.classList.contains('menu-open')));
  document.querySelectorAll('#nav a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

  // short fade between pages
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target === '_blank' || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return;
    if (url.pathname === location.pathname) return;
    e.preventDefault();
    leaveTo(url.href);
  });
}
