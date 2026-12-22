// Sending the two forms on the front page.
//   SITE.formEndpoint set   -> posted there (send.php on Peter's own web hosting, or a form service) and lands in his inbox
//   SITE.formEndpoint empty -> the visitor's own mail program opens with everything filled in, and because many people
//                              have no mail program set up, the message can also be copied and sent any other way
import { SITE } from './data.js';

export async function sendForm({ subject, message, name, email, trap = '' }) {
  const body = new FormData();
  for (const [k, v] of Object.entries({ _subject: subject, message, name, email, website: trap })) body.append(k, v);
  const r = await fetch(SITE.formEndpoint, { method: 'POST', body, headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(r.status);
}

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

export function mailFallback(subject, message, open) {
  const mailto = `mailto:${SITE.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
  const copy = el('button', { type: 'button', className: 'btn btn--ghost btn--small', textContent: 'Kopiér beskeden' });
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(`${subject}\n\n${message}`); copy.textContent = 'Kopieret ✓'; }
    catch { text.hidden = false; text.select(); }
  });
  const text = el('textarea', { readOnly: true, hidden: true, rows: 8, value: `${subject}\n\n${message}`, className: 'form__copy', ariaLabel: 'Din besked' });
  const wrap = el('div', { className: 'form__mail' },
    el('p', { textContent: open ? 'Dit mailprogram åbner nu med beskeden udfyldt. Tryk send, så har Peter den.' : 'Beskeden kunne ikke sendes herfra lige nu.' }),
    el('p', {}, open ? 'Åbner der ikke noget? Kopiér beskeden, og send den til ' : 'Send den som e-mail i stedet til ',
      el('a', { href: mailto, textContent: SITE.email }), ', eller ring på ',
      el('a', { href: `tel:${SITE.phone.replace(/[^+\d]/g, '')}`, textContent: SITE.phone }), '.'),
    copy, text);
  if (open) location.href = mailto;
  return wrap;
}
