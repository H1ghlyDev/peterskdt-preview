// One requestAnimationFrame loop for the whole page: smooth scrolling ticks first, then the 3D scene,
// so the scene always reads this frame's scroll position (two loops fighting is what makes scroll scenes judder).
const subs = [];
let running = false;

function loop(t) {
  for (const fn of subs) fn(t);
  requestAnimationFrame(loop);
}

export function onFrame(fn, first = false) {
  if (first) subs.unshift(fn); else subs.push(fn);
  if (!running) { running = true; requestAnimationFrame(loop); }
}
