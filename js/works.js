// Peter's works: the large view (every photo of a work, with its text) and the category filter.
// The markup comes from tools/build.mjs; texts and photos from WORKS in js/data.js. Used on every page that shows works.
import { WORKS, IDEAS } from './data.js';

const src = (name, base) => `${base}assets/vaerker/${name}${/\.[a-z]+$/i.test(name) ? '' : '.webp'}`;
const cat = (slug) => IDEAS.find((d) => d.slug === slug) || {};

export function initWorks() {
  const box = document.getElementById('lightbox');
  const figures = [...document.querySelectorAll('.work')];
  if (!box || !figures.length) return;
  const $ = (s) => box.querySelector(s);
  const img = $('img'), base = document.querySelector('.works').dataset.base || '';
  const onHome = !!document.getElementById('planlaeg');
  let slides = [], at = 0;

  // one strip of photos through all the works on the page, so the arrows never run into a dead end
  function build() {
    slides = figures.filter((f) => !f.hidden).flatMap((f) => {
      const w = WORKS.find((x) => x.id === f.querySelector('button').dataset.work);
      return w ? w.photos.map((name, i) => ({ w, name, i })) : [];
    });
  }
  function show(i) {
    at = (i + slides.length) % slides.length;
    const { w, name, i: k } = slides[at];
    img.src = src(name, base); img.alt = w.title;
    $('.lightbox__title').textContent = w.title;
    $('.lightbox__meta').textContent = [cat(w.cat).title, w.place, w.year].filter(Boolean).join(' · ');
    $('.lightbox__text').textContent = w.text || ''; $('.lightbox__text').hidden = !w.text;
    $('.lightbox__count').textContent = w.photos.length > 1 ? `Billede ${k + 1} af ${w.photos.length}` : '';
    $('.lightbox__side a').href = `${onHome ? '' : `${base}index.html`}?ydelse=${w.cat}#planlaeg`;
    // the neighbours are fetched ahead, so the next arrow shows its photo at once
    for (const d of [1, -1]) { const n = slides[(at + d + slides.length) % slides.length]; new Image().src = src(n.name, base); }
  }
  for (const f of figures) f.querySelector('button').addEventListener('click', (e) => {
    if (document.documentElement.classList.contains('is-editing')) return;
    build();
    show(slides.findIndex((s) => s.w.id === e.currentTarget.dataset.work));
    box.showModal();
  });
  $('.lightbox__close').addEventListener('click', () => box.close());
  $('.lightbox__nav--prev').addEventListener('click', () => show(at - 1));
  $('.lightbox__nav--next').addEventListener('click', () => show(at + 1));
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') show(at - 1);
    if (e.key === 'ArrowRight') show(at + 1);
  });
  // phones: swipe sideways between photos
  let x0 = null, y0 = 0;
  img.addEventListener('touchstart', (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; }, { passive: true });
  img.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) show(at + (dx < 0 ? 1 : -1));
  }, { passive: true });
  // on the front page the button in the large view picks the service in the planner instead of reloading the page
  if (onHome) $('.lightbox__side a').addEventListener('click', (e) => {
    e.preventDefault(); const slug = slides[at].w.cat; box.close();
    document.dispatchEvent(new CustomEvent('psk:pick', { detail: slug }));
  });

  document.querySelectorAll('.filter').forEach((btn) => btn.addEventListener('click', () => {
    const f = btn.dataset.filter;
    document.querySelectorAll('.filter').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    figures.forEach((t) => { t.hidden = f !== 'alle' && t.dataset.cat !== f; });
    document.querySelector('.works').classList.toggle('is-filtered', f !== 'alle');
  }));
}
