// Small moments. Each one is a few lines, costs nothing until it runs,
// and stays still for anyone who asks their device for less motion.
export const still = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(pointer: fine)');

// The readout scrambles through letters, then locks onto the format, left to right.
const GLYPHS = 'abcdefghijklmnopqrstuvwxyz0123456789';
export function scramble(els, text, ms = 420) {
  if (still.matches) return;
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / ms);
    const fixed = Math.floor(k * text.length);
    const s = text.slice(0, fixed) + [...text.slice(fixed)].map(() => GLYPHS[(Math.random() * GLYPHS.length) | 0]).join('');
    for (const el of els) el.textContent = k < 1 ? s : text;
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Restart a CSS animation by toggling its class.
export function replay(el, cls) {
  if (still.matches || !el) return;
  el.classList.remove(cls);
  void el.getBoundingClientRect();
  el.classList.add(cls);
}

// The format buttons lean toward the pointer, like filings toward a magnet.
export function magnet(area, selector, reach = 110, pull = 0.22) {
  if (!fine.matches) return;
  let raf = 0, x = 0, y = 0;
  const apply = () => {
    raf = 0;
    for (const el of area.querySelectorAll(selector)) {
      const r = el.getBoundingClientRect();
      const dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy);
      el.style.translate = d < reach && !still.matches ? `${(dx * pull * (1 - d / reach)).toFixed(1)}px ${(dy * pull * (1 - d / reach)).toFixed(1)}px` : '';
    }
  };
  area.addEventListener('pointermove', (e) => { x = e.clientX; y = e.clientY; raf ||= requestAnimationFrame(apply); });
  area.addEventListener('pointerleave', () => { x = y = -1e4; raf ||= requestAnimationFrame(apply); });
}

// Ink sparks off a pressed button.
export function sparks(el, n = 9) {
  if (still.matches) return;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.5, d = 38 + Math.random() * 26;
    const s = document.createElement('i');
    s.className = 'spark';
    s.style.setProperty('--dx', `${(Math.cos(a) * d).toFixed(1)}px`);
    s.style.setProperty('--dy', `${(Math.sin(a) * d).toFixed(1)}px`);
    s.style.setProperty('--r', `${((a * 180) / Math.PI).toFixed(0)}deg`);
    el.append(s);
    s.addEventListener('animationend', () => s.remove());
  }
}

// A ticket tears off along its perforation and falls away.
export function tear(li, done, delay = 0) {
  const body = li.querySelector('.ticket-body');
  if (still.matches || !body) return done();
  setTimeout(() => {
    const r = body.getBoundingClientRect();
    const ghost = body.cloneNode(true);
    ghost.classList.add('torn');
    // a cloned canvas comes out blank: copy the picture across
    const from = body.querySelectorAll('canvas'), to = ghost.querySelectorAll('canvas');
    from.forEach((c, i) => to[i]?.getContext('2d')?.drawImage(c, 0, 0));
    Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    document.body.append(ghost);
    body.style.visibility = 'hidden';
    const spin = (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 10);
    ghost.animate([
      { transform: 'none' },
      { transform: `translate(14px, -6px) rotate(${spin / 4}deg)`, offset: 0.25 },
      { transform: `translate(${40 + Math.random() * 60}px, ${innerHeight - r.top + 40}px) rotate(${spin * 2.4}deg)` },
    ], { duration: 720, easing: 'cubic-bezier(.45,0,.8,.4)' }).onfinish = () => ghost.remove();
    li.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.96)' }], { duration: 260, delay: 160, fill: 'forwards' }).onfinish = done;
  }, delay);
}

// Progress in the tab: the title counts up and the icon fills with a pink arc,
// so a long video can convert in a background tab. A finished file waits there too.
const icon = document.querySelector('link[rel="icon"]');
const baseIcon = icon?.href;
const baseTitle = document.title;
let shown = -1, ready = '';
export function tab(p, label) {
  if (p == null) {
    shown = -1;
    if (icon) icon.href = baseIcon;
    document.title = ready && document.hidden ? `Ready: ${ready}` : baseTitle;
    return;
  }
  const pct = Math.round(p * 100);
  if (pct === shown) return;
  shown = pct;
  document.title = `${pct}% ${label}`;
  if (!icon) return;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#e3e6df'; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill();
  g.lineWidth = 3; g.strokeStyle = '#1d2126'; g.beginPath(); g.arc(32, 32, 24, 0, 7); g.stroke();
  g.lineCap = 'round'; g.lineWidth = 9; g.strokeStyle = '#ff4d8d';
  g.beginPath(); g.arc(32, 32, 24, -Math.PI / 2, -Math.PI / 2 + Math.max(0.05, p) * Math.PI * 2); g.stroke();
  icon.href = c.toDataURL();
}
export function finished(name) {
  if (navigator.vibrate && !fine.matches) navigator.vibrate(14);
  if (!document.hidden) return;
  ready = name;
  document.title = `Ready: ${name}`;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && ready) { ready = ''; if (shown < 0) document.title = baseTitle; } });

// Night and day spread out as a circle from the button that switched them.
export function spread(button, change) {
  if (still.matches || !document.startViewTransition) return change();
  const r = button.getBoundingClientRect();
  document.documentElement.style.setProperty('--vx', `${r.left + r.width / 2}px`);
  document.documentElement.style.setProperty('--vy', `${r.top + r.height / 2}px`);
  document.startViewTransition(change);
}

// For whoever opens the console.
export function hello(source) {
  console.log('%crecast%c  Every conversion happens in this tab; nothing is sent anywhere. Read how: ' + source,
    'color:#2b44d4;font:900 22px monospace;text-shadow:2px 1.5px 0 #ff4d8d', 'color:inherit;font:13px system-ui');
}
