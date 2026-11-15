// Light and dark theme. Starts from the device setting (an inline script in <head> sets it before the first paint),
// then remembers the visitor's own choice. The 3D scene listens through onTheme.
const KEY = 'psk-theme';
const META = { light: '#f5f7f1', dark: '#0a0c0b' };
const subs = [];

export const getTheme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
export const onTheme = (fn) => subs.push(fn);

function apply(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META[theme]);
  const btn = document.getElementById('theme-btn');
  btn?.setAttribute('aria-label', theme === 'light' ? 'Skift til mørkt tema' : 'Skift til lyst tema');
  subs.forEach((fn) => fn(theme));
}

export function initTheme() {
  apply(getTheme());
  document.getElementById('theme-btn')?.addEventListener('click', () => {
    const next = getTheme() === 'light' ? 'dark' : 'light';
    try { localStorage.setItem(KEY, next); } catch { /* private window: the choice just isn't remembered */ }
    document.documentElement.classList.add('theme-fading');
    apply(next);
    setTimeout(() => document.documentElement.classList.remove('theme-fading'), 500);
  });
}
