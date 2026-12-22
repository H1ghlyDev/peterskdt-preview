// The in-page editor. Runs on every page (loaded by js/site.js) when the page sits in the admin panel's editor frame
// (window.name 'psk-edit', which survives navigating from page to page) or is opened with ?edit. Only a logged-in
// admin gets anything: without a session the API refuses and the page stays an ordinary page.
//   data-edit="tN"        hand-written texts of the front page  -> /api/page-edits (rewrites index.html)
//   data-edit-img="key"   hand-picked photos of the front page   -> /api/page-edits
//   data-field="PATH"     texts generated from content/site.json -> /api/fields (writes the content, rebuilds pages)
//   data-field-img="PATH" photos from content/site.json          -> /api/fields
const api = async (path, opts = {}) => {
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', 'X-PSK-Admin': '1', ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Fejl ${r.status}`);
  return j;
};
const inFrame = window.name === 'psk-edit';
const tell = (msg) => { try { if (inFrame) parent.postMessage({ psk: 'editor', ...msg }, location.origin); } catch { /* not in the panel */ } };

async function upload(file, kind, name) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const cv = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  let dataUrl = cv.toDataURL('image/webp', 0.84);
  if (!dataUrl.startsWith('data:image/webp')) dataUrl = cv.toDataURL('image/jpeg', 0.86);
  return (await api('/api/upload', { method: 'POST', body: JSON.stringify({ dataUrl, kind, name }) })).path;
}
const pick = () => new Promise((res) => {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
  input.onchange = () => res(input.files[0] || null);
  input.click();
});

export async function startEditing() {
  try { await api('/api/me'); } catch { return; }   // not an admin: nothing changes
  const root = document.documentElement;
  root.classList.add('is-editing');
  // no cross-page fade inside the editor frame (it only aborts there and fills the console)
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '@view-transition { navigation: none; }' }));
  const pageTexts = {}, pageImages = {}, fields = {}, fieldImages = {};
  const count = () => Object.keys(pageTexts).length + Object.keys(pageImages).length + Object.keys(fields).length + Object.keys(fieldImages).length;

  const bar = document.createElement('div');
  bar.className = 'edit-bar';
  bar.innerHTML = '<span class="edit-bar__hint">Klik på en tekst for at rette den, eller på et billede for at skifte det. Links virker som normalt, så du kan gå til en anden side.</span><b class="edit-bar__count"></b><button type="button" class="btn btn--ghost edit-bar__undo" hidden>Fortryd</button><button type="button" class="btn edit-bar__save" disabled>Gem</button>';
  document.body.appendChild(bar);
  const label = bar.querySelector('.edit-bar__count'), save = bar.querySelector('.edit-bar__save'), undo = bar.querySelector('.edit-bar__undo');
  const changed = () => {
    const n = count();
    label.textContent = n ? `${n} ændring${n > 1 ? 'er' : ''} ikke gemt` : '';
    save.disabled = !n; undo.hidden = !n;
    tell({ dirty: n });
  };

  // ---- texts ----
  const plain = (() => { const t = document.createElement('div'); t.contentEditable = 'plaintext-only'; return t.contentEditable === 'plaintext-only'; })();
  for (const el of document.querySelectorAll('[data-edit], [data-field]')) {
    el.contentEditable = el.dataset.field && plain ? 'plaintext-only' : 'true';
    el.spellcheck = true;
    el.addEventListener('input', () => {
      if (el.dataset.field) fields[el.dataset.field] = el.innerText;
      else pageTexts[el.dataset.edit] = el.innerHTML;
      el.classList.add('is-changed'); changed();
    });
    el.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
    // one line texts: Enter finishes instead of breaking the layout
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && /^(H\d|SUMMARY|SPAN|DT|DD|LI|B)$/.test(el.tagName)) { e.preventDefault(); el.blur(); } });
  }
  // a text inside a link or a fold-out: clicking it edits instead of following the link or folding
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-edit], [data-field]')) { e.preventDefault(); return; }
    const a = e.target.closest('a[href]');
    if (!a || a.target === '_blank') return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) { e.preventDefault(); return; }   // stay inside the site while editing
    if (count() && !confirm('Du har ændringer, der ikke er gemt. Vil du forlade siden uden at gemme?')) e.preventDefault();
  }, true);
  for (const s of document.querySelectorAll('summary[data-field]')) s.addEventListener('keydown', (e) => { if (e.key === ' ') e.stopPropagation(); });

  // ---- photos: a click on a marked photo swaps it (even when the photo sits inside a link or a button) ----
  for (const img of document.querySelectorAll('[data-edit-img], [data-field-img]')) img.title = 'Klik for at skifte billedet';
  document.addEventListener('click', async (e) => {
    const img = e.target.closest('[data-edit-img], [data-field-img]');
    if (!img) return;
    e.preventDefault(); e.stopPropagation();
    const file = await pick(); if (!file) return;
    img.classList.add('is-uploading');
    try {
      const path = img.dataset.fieldImg || '';
      const kind = path.startsWith('NEWS') ? 'news' : /^(IDEAS|WORKS)/.test(path) ? 'vaerker' : 'page';
      const p = await upload(file, kind, img.alt || img.dataset.editImg || 'billede');
      img.src = new URL(p, location.origin + '/').href; img.removeAttribute('srcset');
      if (img.dataset.fieldImg) fieldImages[img.dataset.fieldImg] = p; else pageImages[img.dataset.editImg] = p;
      img.classList.add('is-changed'); changed();
    } catch (err) { alert(`Billedet kunne ikke uploades: ${err.message}`); }
    img.classList.remove('is-uploading');
  }, true);

  // ---- save / undo ----
  async function saveAll() {
    save.disabled = true; save.textContent = 'Gemmer …';
    try {
      let n = 0;
      if (Object.keys(pageTexts).length + Object.keys(pageImages).length) n += (await api('/api/page-edits', { method: 'POST', body: JSON.stringify({ texts: pageTexts, images: pageImages }) })).saved;
      if (Object.keys(fields).length + Object.keys(fieldImages).length) n += (await api('/api/fields', { method: 'POST', body: JSON.stringify({ fields, images: fieldImages }) })).saved;
      for (const o of [pageTexts, pageImages, fields, fieldImages]) for (const k of Object.keys(o)) delete o[k];
      document.querySelectorAll('.is-changed').forEach((el) => el.classList.remove('is-changed'));
      save.textContent = 'Gem'; changed(); label.textContent = `Gemt (${n}). Siden er opdateret.`;
      tell({ saved: n });
    } catch (e) { save.textContent = 'Gem'; save.disabled = false; label.textContent = `Fejl: ${e.message}`; }
  }
  save.addEventListener('click', saveAll);
  undo.addEventListener('click', () => { if (confirm('Fortryd alle ændringer, der ikke er gemt?')) { for (const o of [pageTexts, pageImages, fields, fieldImages]) for (const k of Object.keys(o)) delete o[k]; location.reload(); } });
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (count()) saveAll(); } });
  addEventListener('beforeunload', (e) => { if (count() && !inFrame) e.preventDefault(); });
  // the panel asks before it switches page itself
  addEventListener('message', (e) => { if (e.origin === location.origin && e.data?.psk === 'panel' && e.data.ask === 'dirty') tell({ dirty: count() }); });
  tell({ page: location.pathname + location.hash, title: document.title, dirty: 0 });
  changed();
}
