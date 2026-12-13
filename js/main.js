import { initSite, scrollToTarget, onLenis, onScrollInput, EDITING } from './site.js';
import { onFrame } from './ticker.js';
import { IDEAS, SITE } from './data.js';

window.__pskBoot = true;   // the safety net in index.html stands down
initSite();   // also starts the in-page editor inside the admin panel (js/site.js)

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

/* ------------------------------------------------ 3D scene, sized to the machine
   Peter's clients open this on anything. The graphics chip decides the quality before anything loads:
   no WebGL 2 or software rendering -> the static page (with Peter's photo), weak/integrated chips, small
   screens, little memory or few cores -> the light scene, strong GPUs -> everything. While it runs, the scene
   lowers its own quality if frames are slow, and gives up for the static page if even the lightest version
   can't keep up, if it hasn't loaded within 25 s, or if the GPU drops the context. ?lite / ?full / ?static force a level. */
let scene3d = null;
const fallback = () => {
  if (document.documentElement.classList.contains('no-webgl')) return;
  document.documentElement.classList.add('no-webgl');
  try { scene3d?.renderer.dispose(); scene3d?.renderer.forceContextLoss(); } catch { /* already gone */ }
  measure(); onScroll();
};
function probeGPU() {
  try {
    const c = document.createElement('canvas');
    // a "major performance caveat" is software rendering: such machines get the static page
    const gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) return { ok: false, r: '' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { ok: true, r };
  } catch { return { ok: false, r: '' }; }
}
// in the editor the front page is shown without the 3D story (lighter, and nothing moves under the cursor)
const forced = EDITING ? 'static' : (location.search.match(/[?&](lite|full|static)\b/) || [])[1];
const gpu = forced === 'static' ? { ok: false, r: '' } : probeGPU();
if (!gpu.ok || (!forced && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu.r))) fallback();
else {
  const r = gpu.r, cores = navigator.hardwareConcurrency || 8, mem = navigator.deviceMemory || 8;
  const weakGPU = /intel/i.test(r) && !/iris|arc/i.test(r) || /mali|adreno|powervr|videocore|vivante|tegra/i.test(r);
  const strongGPU = /nvidia|geforce|quadro|rtx|gtx|radeon.*(rx|pro)|apple (m\d|gpu)|intel.*arc/i.test(r);
  const small = matchMedia('(max-width: 760px)').matches;
  const quality = forced === 'lite' ? 0 : forced === 'full' ? 2
    : small || weakGPU || mem < 4 || cores <= 4 ? 0 : strongGPU && cores >= 8 ? 2 : 1;
  document.documentElement.dataset.quality = String(quality);
  // phones: the opening shows Peter's photo at once and the 3D (several MB) loads only when the visitor scrolls,
  // touches the page, or after a few idle seconds, so the first screen is quick and cheap on mobile data
  const defer = small && !forced;
  if (defer) document.documentElement.classList.add('defer-3d');
  let started = false;
  const start3d = () => {
    if (started) return; started = true;
    for (const ev of ['scroll', 'touchstart', 'pointerdown', 'keydown']) removeEventListener(ev, start3d);
    load3d();
  };
  if (defer) {
    for (const ev of ['scroll', 'touchstart', 'pointerdown', 'keydown']) addEventListener(ev, start3d, { passive: true });
    addEventListener('load', () => setTimeout(start3d, 4000));
  } else start3d();
}
function load3d() {
  const quality = +document.documentElement.dataset.quality;
  const fontReady = Promise.race([
    document.fonts?.load("500 54px 'Source Serif 4'") ?? Promise.resolve(),
    new Promise((res) => setTimeout(res, 1500)),
  ]);
  const giveUp = setTimeout(() => { if (!document.body.classList.contains('is-ready')) fallback(); }, 25000);
  Promise.all([import('./scene.js'), fontReady])
    .then(([{ createScene, REST }]) => {
      if (document.documentElement.classList.contains('no-webgl')) return;
      rest = REST;
      $('#scene').addEventListener('webglcontextlost', (e) => { e.preventDefault(); fallback(); });
      scene3d = createScene({
        canvas: $('#scene'), ideas: IDEAS, cards, lines, getScroll, name: SITE.name, quality,
        onReady: () => { clearTimeout(giveUp); document.body.classList.add('is-ready'); measure(); },
        onTooSlow: fallback,
      });
    })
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
    if (!rest || gliding || lenis.isScrolling || !document.body.classList.contains('is-ready') || document.documentElement.classList.contains('no-webgl')) return;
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

/* ------------------------------------------------ scroll reveal (below the story) */
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  document.documentElement.classList.add('js-reveal');
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  const mark = (sel, cls, step = 0) => $$(sel).forEach((el, i) => { el.classList.add(cls); if (step) el.style.setProperty('--rd', `${(i % 3) * step}s`); io.observe(el); });
  mark('.after-stage .sec-head, .svc-cta, .about__text, .price-factors, .visit, .planner__intro, .stay__text, .faq__list, .footer__top', 'reveal');
  mark('.svc-card', 'reveal', 0.09);
  mark('.steps li', 'reveal', 0.08);
  mark('.tile', 'reveal', 0.07);
  mark('.news-card', 'reveal', 0.09);
  mark('.about__media, .stay__photo', 'reveal-img');
}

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
