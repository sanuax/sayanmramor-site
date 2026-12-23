// The chosen button of a segmented row does not jump: its light pill flows from the old one to the
// new, stretching on the way and settling (2026-12-23, from the owner's video on motion). The row
// must be positioned; its buttons stand over the pill. Nothing with reduced motion or on the tour,
// where the chosen room has its own filling.
export function slidePill(from, to) {
  const row = to.parentElement, doc = to.ownerDocument, win = doc.defaultView;
  if (!row || !to.animate || win.matchMedia('(prefers-reduced-motion: reduce)').matches || to.closest('.is-touring')) return;
  row.querySelectorAll('.sr-slide').forEach(p => p.remove());
  const pill = doc.createElement('span');
  pill.className = 'sr-slide';
  pill.setAttribute('aria-hidden', 'true');
  row.appendChild(pill);
  const box = b => ({ left: b.offsetLeft + 'px', width: b.offsetWidth + 'px' });
  pill.style.top = to.offsetTop + 'px';
  pill.style.height = to.offsetHeight + 'px';
  const left = Math.min(from.offsetLeft, to.offsetLeft);
  const right = Math.max(from.offsetLeft + from.offsetWidth, to.offsetLeft + to.offsetWidth);
  const time = { duration: 420, easing: 'cubic-bezier(0.45, 0, 0.2, 1)', fill: 'forwards' };
  const run = pill.animate([
    box(from),
    { left: left + (right - left) * 0.1 + 'px', width: (right - left) * 0.8 + 'px', transform: 'scaleY(0.82)', offset: 0.45 },
    box(to),
  ], time);
  // The new button takes its own look back once the pill has arrived under it.
  const ink = win.getComputedStyle(from).color;
  to.animate([
    { backgroundColor: 'transparent', color: ink }, { backgroundColor: 'transparent', color: ink, offset: 0.55 },
    { backgroundColor: 'transparent', color: '#1e1a16', offset: 0.99 },
  ], { duration: time.duration });
  run.onfinish = run.oncancel = () => pill.remove();
}
