import { initSite, scrollToTarget, onLenis, onScrollInput } from './site.js';
import { onFrame } from './ticker.js';
import { IDEAS, SITE } from './data.js';

initSite();

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const stage = $('#sindet');
const layer = $('#ideas-layer');
const svg = $('#ideas-lines');
const header = $('#site-header');
const after = $('.after-stage');

/* ------------------------------------------------ idea cards over the 3D head */
const cards = [], lines = [];
IDEAS.forEach((idea) => {
  const a = document.createElement('a');
  a.className = 'idea-card';
  a.href = `ideer/${idea.slug}.html`;
  a.tabIndex = -1;
  a.innerHTML = `
    <span class="idea-card__img"><img src="assets/ideer/${idea.slug}.svg" alt="" decoding="async" width="1200" height="900"></span>
    <span class="idea-card__body">
      <span class="idea-card__title">${idea.title}</span>
      <span class="idea-card__short">${idea.short}</span>
      <span class="idea-card__go">Læs mere →</span>
    </span>`;
  layer.appendChild(a);
  cards.push(a);
  // rasterise the card art while idle, not on the frame the card first fades in
  const img = a.querySelector('img');
  (window.requestIdleCallback || setTimeout)(() => img.decode?.().catch(() => {}), { timeout: 4000 });
  const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  svg.appendChild(ln);
  lines.push(ln);
});

/* ------------------------------------------------ scroll state */
let stageTop = 0, stageH = 1, afterTop = 0, vh = innerHeight;
const measure = () => { stageTop = stage.offsetTop; stageH = stage.offsetHeight; afterTop = after.offsetTop; vh = innerHeight; };
measure();
addEventListener('resize', measure);
addEventListener('load', measure);
if ('ResizeObserver' in window) new ResizeObserver(measure).observe(document.body);

const getScroll = () => {
  const y = scrollY;
  return {
    p: clamp((y - stageTop) / (stageH - vh)),
    hp: clamp(y / Math.max(1, stageTop)),
    active: !document.documentElement.classList.contains('no-webgl') && y < stageTop + stageH,
  };
};

const captions = $$('.caption').map((el) => ({ el, r: el.dataset.range.split(' ').map(Number) }));
let plannerInView = false;
function onScroll() {
  const y = scrollY;
  const { p } = getScroll();
  const inStage = y >= stageTop - vh * 0.35 && y < stageTop + stageH - vh * 0.6;
  for (const c of captions) c.el.classList.toggle('is-visible', inStage && p >= c.r[0] && p < c.r[1]);
  stage.style.setProperty('--p', p.toFixed(4));
  layer.classList.toggle('is-active', inStage && p > 0.28 && p < 0.86);
  header.classList.toggle('is-dark', y + 60 < afterTop);
  document.body.classList.toggle('show-sticky', y > vh * 0.8 && !plannerInView);
}
addEventListener('scroll', onScroll, { passive: true });
onScroll();

/* ------------------------------------------------ 3D scene (static fallback without WebGL) */
const fallback = () => { document.documentElement.classList.add('no-webgl'); measure(); onScroll(); };
let webgl = false;
try { webgl = !!document.createElement('canvas').getContext('webgl2'); } catch { webgl = false; }
if (!webgl) fallback();
else {
  const lowEnd = matchMedia('(max-width: 760px)').matches || (navigator.hardwareConcurrency || 8) <= 4;
  const fontReady = Promise.race([
    document.fonts?.load("500 54px 'Source Serif 4'") ?? Promise.resolve(),
    new Promise((r) => setTimeout(r, 1500)),
  ]);
  Promise.all([import('./scene.js'), fontReady])
    .then(([{ createScene, REST }]) => (rest = REST, createScene({
      canvas: $('#scene'), ideas: IDEAS, cards, lines, getScroll, name: SITE.name, quality: lowEnd ? 0 : 1,
      onReady: () => { document.body.classList.add('is-ready'); measure(); },
    })))
    .catch((err) => { console.error(err); fallback(); });
}

/* ------------------------------------------------ Igloo-style auto-centre
   When the reader stops inside the story (or between the hero and it), the scroll glides on into the nearest
   composed frame: Peter whole, the burst, each world, Peter again. It waits until they have really let go
   (1.3 s, Igloo uses 1.4), eases in and out, and any new wheel / touch / key takes over at once. */
let rest = null;
onLenis((lenis) => {
  let lastInput = performance.now(), gliding = false, settledAt = -1, dir = 0, prevY = 0;
  const touch = (d) => { lastInput = performance.now(); if (d?.deltaY) dir = Math.sign(d.deltaY); if (gliding) { gliding = false; lenis.targetScroll = lenis.animatedScroll; } };
  onScrollInput(touch);
  for (const ev of ['keydown', 'pointerdown', 'touchstart']) addEventListener(ev, touch, { passive: true });
  lenis.on('scroll', () => {
    const y = lenis.animatedScroll;
    if (!gliding && lenis.isScrolling === 'native') { lastInput = performance.now(); if (y !== prevY) dir = Math.sign(y - prevY); }
    prevY = y;
  });
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  onFrame(() => {
    if (!rest || gliding || lenis.isScrolling || !document.body.classList.contains('is-ready')) return;
    if (performance.now() - lastInput < 1300 || document.activeElement?.closest?.('form, dialog')) return;
    const y = lenis.animatedScroll, span = stageH - vh;
    if (Math.abs(y - settledAt) < 2 || y > stageTop + span - 2) return;       // after the story: an ordinary page
    const pts = [0, ...rest.map((p) => stageTop + p * span)];
    // nearest frame, but a frame ahead in the direction they were going counts as closer: it carries on, never pulls back
    const cost = (q) => Math.abs(q - y) * (Math.sign(q - y) === dir ? 0.6 : 1);
    let best = pts[0];
    for (const q of pts) if (cost(q) < cost(best)) best = q;
    const dist = Math.abs(best - y);
    if (dist < 2 || dist > vh * 1.6) { settledAt = y; return; }               // already there, or a long way off: leave it
    gliding = true;
    lenis.scrollTo(best, {
      duration: Math.min(2.2, 1.0 + (dist / vh) * 0.75), easing: ease, force: true,
      onComplete: () => { gliding = false; settledAt = lenis.animatedScroll; },
    });
  });
});

/* ------------------------------------------------ gallery: filter + lightbox */
const tiles = $$('.tile');
$$('.filter').forEach((btn) => btn.addEventListener('click', () => {
  $$('.filter').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
  const f = btn.dataset.filter;
  tiles.forEach((t) => { t.hidden = f !== 'alle' && t.dataset.cat !== f; });
}));

const box = $('#lightbox');
let boxList = [], boxIdx = 0;
function showBox(i) {
  boxIdx = (i + boxList.length) % boxList.length;
  const b = boxList[boxIdx];
  $('img', box).src = b.dataset.full;
  $('img', box).alt = b.dataset.title;
  $('figcaption span', box).textContent = b.dataset.title;
  $('figcaption a', box).href = b.dataset.link;
}
tiles.forEach((t) => $('button', t)?.addEventListener('click', (e) => {
  boxList = tiles.filter((x) => !x.hidden).map((x) => $('button', x));
  showBox(boxList.indexOf(e.currentTarget));
  box.showModal();
}));
$('.lightbox__close', box)?.addEventListener('click', () => box.close());
$('.lightbox__nav--prev', box)?.addEventListener('click', () => showBox(boxIdx - 1));
$('.lightbox__nav--next', box)?.addEventListener('click', () => showBox(boxIdx + 1));
box?.addEventListener('click', (e) => { if (e.target === box) box.close(); });
box?.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') showBox(boxIdx - 1);
  if (e.key === 'ArrowRight') showBox(boxIdx + 1);
});

/* ------------------------------------------------ project planner */
const form = $('#planner');
const steps = $$('.step', form);
const err = $('#form-error');
let cur = 0;

function show(i) {
  cur = i;
  steps.forEach((s, k) => s.classList.toggle('is-active', k === i));
  $('#prev').hidden = i === 0;
  $('#next').hidden = i === steps.length - 1;
  $('#send').hidden = i !== steps.length - 1;
  $('#step-label').textContent = `Trin ${i + 1} af ${steps.length}`;
  $('#step-bar').style.width = `${((i + 1) / steps.length) * 100}%`;
  err.textContent = '';
}

function validate(i) {
  err.textContent = '';
  $$('.field', form).forEach((f) => f.classList.remove('is-invalid'));
  if (i === 0 && !$$('input[name="ydelse"]:checked', form).length) {
    err.textContent = 'Vælg mindst én ting. Er du i tvivl, så vælg "Ved ikke endnu".';
    return false;
  }
  if (i === 3) {
    const name = form.navn, mail = form.email;
    if (!name.value.trim()) { name.closest('.field').classList.add('is-invalid'); err.textContent = 'Skriv gerne dit navn.'; name.focus(); return false; }
    if (!/^\S+@\S+\.\S+$/.test(mail.value.trim())) { mail.closest('.field').classList.add('is-invalid'); err.textContent = 'Tjek venligst din e-mail.'; mail.focus(); return false; }
    if (!form.samtykke.checked) { err.textContent = 'Sæt flueben, så Peter må svare dig.'; return false; }
  }
  return true;
}

const values = () => {
  const d = new FormData(form);
  return {
    ydelse: d.getAll('ydelse'), for: d.get('for') || '', sted: (d.get('sted') || '').trim(),
    budget: d.get('budget') || '', tid: d.get('tid') || '', besked: (d.get('besked') || '').trim(),
    navn: (d.get('navn') || '').trim(), telefon: (d.get('telefon') || '').trim(), email: (d.get('email') || '').trim(), kontakt: d.get('kontakt') || '',
  };
};
function summarize() {
  const v = values();
  const set = (k, t) => { const el = $(`[data-sum="${k}"]`); if (el) el.textContent = t || '–'; };
  set('ydelse', v.ydelse.join(', ') || 'Ikke valgt endnu');
  set('for', v.for); set('sted', v.sted); set('budget', v.budget); set('tid', v.tid);
}
form.addEventListener('input', summarize);
form.addEventListener('change', summarize);

$('#next').addEventListener('click', () => { if (validate(cur)) show(cur + 1); });
$('#prev').addEventListener('click', () => show(cur - 1));
form.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.tagName === 'INPUT' && cur < steps.length - 1) { e.preventDefault(); $('#next').click(); }
});

function pick(slug) {
  const input = $(`input[data-slug="${slug}"]`, form);
  if (input) { input.checked = true; summarize(); }
}
const qs = new URLSearchParams(location.search).get('ydelse');
if (qs) pick(qs);
$$('[data-pick]').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  pick(a.dataset.pick);
  show(0);
  history.replaceState(null, '', `?ydelse=${a.dataset.pick}#planlaeg`);
  scrollToTarget('#planlaeg');
}));

function done(viaMail, name) {
  form.classList.add('is-done');
  $('#done').hidden = false;
  $('#done-name').textContent = name ? `, ${name.split(' ')[0]}` : '';
  $('#done-text').textContent = viaMail
    ? 'Dit mailprogram åbner nu med forespørgslen udfyldt. Tryk send, så har Peter den.'
    : 'Peter har fået din forespørgsel og vender tilbage hurtigst muligt.';
  $('#done').focus();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!validate(3)) return;
  const v = values();
  const body = [
    `Ønsker: ${v.ydelse.join(', ')}`, `For: ${v.for || '-'}`, `Sted: ${v.sted || '-'}`,
    `Budget: ${v.budget || '-'}`, `Tidspunkt: ${v.tid || '-'}`, '', 'Om projektet:', v.besked || '-', '',
    `Navn: ${v.navn}`, `Telefon: ${v.telefon || '-'}`, `E-mail: ${v.email}`, `Kontakt: ${v.kontakt}`,
  ].join('\n');
  const subject = `Forespørgsel fra hjemmesiden: ${v.ydelse[0] || 'nyt projekt'}`;
  const mailto = `mailto:${SITE.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  if (!SITE.formEndpoint) { location.href = mailto; done(true, v.navn); return; }
  $('#send').disabled = true;
  try {
    const data = new FormData(form);
    data.append('_subject', subject);
    const r = await fetch(SITE.formEndpoint, { method: 'POST', body: data, headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(r.status);
    done(false, v.navn);
  } catch {
    err.innerHTML = `Det lykkedes ikke at sende. <a href="${mailto}">Send den som e-mail i stedet</a>.`;
  } finally {
    $('#send').disabled = false;
  }
});

/* ------------------------------------------------ consultant visit booking */
const visit = $('#visit');
visit.addEventListener('submit', async (e) => {
  e.preventDefault();
  const status = $('#visit-status'), f = new FormData(visit), g = (k) => (f.get(k) || '-').toString().trim() || '-';
  const subject = `Konsulentbesøg: ${g('navn')}`;
  const body = [`Navn: ${g('navn')}`, `Telefon: ${g('telefon')}`, `E-mail: ${g('email')}`, `Sted: ${g('adresse')}`, `Tidspunkt: ${g('tid')}`, '', 'Drømmen:', g('besked')].join('\n');
  const mailto = `mailto:${SITE.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  if (!SITE.formEndpoint) { location.href = mailto; status.textContent = 'Dit mailprogram åbner nu med bookingen udfyldt. Tryk send, så har Peter den.'; return; }
  try {
    f.append('_subject', subject);
    const r = await fetch(SITE.formEndpoint, { method: 'POST', body: f, headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(r.status);
    status.textContent = 'Tak! Peter vender tilbage og aftaler en dag.';
    visit.reset();
  } catch {
    status.innerHTML = `Det lykkedes ikke at sende. <a href="${mailto}">Send den som e-mail i stedet</a>.`;
  }
});

new IntersectionObserver(([e]) => { plannerInView = e.isIntersecting; onScroll(); }, { threshold: 0.15 }).observe($('#planlaeg'));
show(0);
summarize();
