// Shared UI for all pages: smooth scrolling, mobile menu and page transitions.
import { onFrame } from './ticker.js';

// Smooth, inertial wheel scrolling (Lenis), ticked from the shared frame loop. Touch keeps native scrolling,
// reduced-motion users get plain scrolling, and a failed load just leaves native scrolling in place.
let lenis = null;
async function smoothScroll() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try {
    const { default: Lenis } = await import('https://cdn.jsdelivr.net/npm/lenis@1.3.26/dist/lenis.mjs');
    lenis = new Lenis({ autoRaf: false, lerp: 0.11, anchors: { offset: -80 } });
    onFrame((t) => lenis.raf(t), true);
  } catch { /* native scrolling */ }
}

export function scrollToTarget(selector) {
  if (lenis) lenis.scrollTo(selector, { offset: -80 });
  else document.querySelector(selector)?.scrollIntoView({ behavior: 'smooth' });
}

export function leaveTo(href) {
  const t = document.getElementById('transition');
  if (!t || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { location.href = href; return; }
  t.classList.add('is-leaving');
  setTimeout(() => { location.href = href; }, 380);
}

export function initSite() {
  smoothScroll();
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
