import '@fontsource-variable/doto/full.css';
import '@fontsource-variable/atkinson-hyperlegible-next';
import './styles.css';
import { FORMATS, FAMILIES, READABLE, targetsFor, engineFor, detect, ext, baseName, canRead } from './formats.js';
import { convert, combinePdf, warm, pdfThumb, zip } from './run.js';
import { optionsFor } from './options.js';
import { scramble, replay, magnet, sparks, tear, tab, finished, spread, hello } from './fx.js';

const $ = (s) => document.querySelector(s);

// Where the site starts (a conversion page lives one folder down), and the conversion
// this page is set to, if any: on /heic-to-jpg/ every HEIC dropped becomes a JPG at once.
const ROOT = new URL(document.documentElement.dataset.root || './', location.href);
const PRESET = (() => {
  const { from, to } = document.documentElement.dataset;
  return from && to && engineFor(from, to) ? { from, to } : null;
})();
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) el.style.setProperty(p.startsWith('--') ? p : p.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()), x);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
};
const size = (n) => (n < 1000 ? `${n} bytes` : n < 1e6 ? `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0)} KB` : n < 1e9 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${(n / 1e9).toFixed(2)} GB`);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 4200);
}

// ---------------------------------------------------------------- theme

const themeBtn = $('#theme-btn');
const isNight = () => document.documentElement.dataset.theme === 'night' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
function paintTheme() {
  themeBtn.textContent = isNight() ? 'Day' : 'Night';
  themeBtn.setAttribute('aria-pressed', String(isNight()));
}
themeBtn.onclick = () => spread(themeBtn, () => {
  const next = isNight() ? 'day' : 'night';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('recast-theme', next); } catch {}
  paintTheme();
});
paintTheme();

// ---------------------------------------------------------------- the dial's ink

const NS = 'http://www.w3.org/2000/svg';
const ticksG = $('#ticks');
const TICKS = 72;
for (let i = 0; i < TICKS; i++) {
  const a = (i / TICKS) * Math.PI * 2;
  const major = i % 9 === 0;
  const r1 = major ? 262 : 271, r2 = 284;
  const l = document.createElementNS(NS, 'line');
  l.setAttribute('x1', (Math.sin(a) * r1).toFixed(1));
  l.setAttribute('y1', (-Math.cos(a) * r1).toFixed(1));
  l.setAttribute('x2', (Math.sin(a) * r2).toFixed(1));
  l.setAttribute('y2', (-Math.cos(a) * r2).toFixed(1));
  if (major) l.classList.add('major');
  l.style.setProperty('--i', i);
  ticksG.append(l);
}
const bezel = $('#bezel');
bezel.textContent = READABLE.map(ext).join('   ') + '   ';
bezel.setAttribute('textLength', '1530');
bezel.setAttribute('lengthAdjust', 'spacing');

const runArc = $('#run-arc');
function ring(p) {
  if (p == null) {
    runArc.classList.remove('on');
    if (dial.classList.contains('busy')) { dial.classList.remove('busy'); replay(dial, 'snap'); }
    return;
  }
  runArc.classList.add('on');
  dial.classList.add('busy');
  runArc.style.strokeDasharray = `${Math.max(0.002, Math.min(1, p))} 1`;
}

// ---------------------------------------------------------------- files

let files = [];
let cur = null;
let nextId = 1;

async function head(blob) {
  // enough of the file to recognise it; zips are read whole (up to 64 MB) so their contents can be checked
  const small = blob.size <= 64e6;
  const first = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
  const zipLike = first[0] === 0x50 && first[1] === 0x4b;
  return new Uint8Array(await (zipLike && small ? blob : blob.slice(0, 65536)).arrayBuffer());
}

async function add(list) {
  const added = [];
  for (const blob of list) {
    if (!blob.size) { toast(`${blob.name} is empty.`); continue; }
    let format = null;
    try { format = detect(await head(blob), blob.name || ''); } catch {}
    const f = { id: nextId++, blob, name: blob.name || `file.${ext(format || 'bin')}`, format, done: new Map() };
    files.push(f);
    added.push(f);
  }
  if (!added.length) return;
  cur = added[0];
  if (PRESET) {
    const fits = added.filter((f) => engineFor(f.format, PRESET.to));
    draw();
    for (const f of fits) start(f, PRESET.to, undefined, true);
    const misfits = added.length - fits.length;
    if (misfits) toast(misfits === 1 && added.length === 1
      ? `This file can’t become ${ext(PRESET.to).toUpperCase()}. Choose another format on the dial.`
      : `${plural(misfits, 'file')} can’t become ${ext(PRESET.to).toUpperCase()}; the others are converting.`);
    return;
  }
  const t = canRead(cur.format) && targetsFor(cur.format)[0];
  if (t) warm(t.engine, cur.format, t.to);
  draw();
  if (added.length > 1) toast(`${plural(added.length, 'file')} open. Choose a format for this one, or convert them all below.`);
}

function close(f) {
  files = files.filter((x) => x !== f);
  if (cur === f) cur = files.at(-1) || null;
  draw();
}

// ---------------------------------------------------------------- drawing the bench

const dial = $('#dial');
const core = $('#core');
const targetsEl = $('#targets');

function draw() {
  drawCore();
  drawTargets();
  drawRack();
  $('#samples').hidden = files.length > 0 || !!PRESET;
}

let shownKey = '';
function drawCore() {
  dial.classList.toggle('has-file', !!cur);
  dial.classList.toggle('preset', !cur && !!PRESET);
  if (!cur && PRESET) {
    const code = ext(PRESET.from);
    core.replaceChildren(
      h('div', { class: `readout${code.length > 4 ? ' long' : ''}`, 'aria-hidden': 'true' }, h('span', { text: code }), h('span', { text: code })),
      h('p', { class: 'slot-sub', text: `Drop files here. Each becomes ${ext(PRESET.to).toUpperCase()} as soon as it lands.` }),
      h('button', { type: 'button', class: 'btn btn--ink', text: 'Choose files', onclick: () => $('#picker').click() }),
    );
    return;
  }
  if (!cur) {
    core.replaceChildren(
      h('p', { class: 'slot-title', text: 'drop a file' }),
      h('p', { class: 'slot-sub', text: 'Pictures, video, sound, documents, tables and data.' }),
      h('button', { type: 'button', class: 'btn btn--ink', text: 'Choose files', onclick: () => $('#picker').click() }),
    );
    return;
  }
  const f = cur;
  const code = f.format ? ext(f.format) : '?';
  const readout = h('div', { class: `readout${code.length > 4 ? ' long' : ''}`, 'aria-hidden': 'true' }, h('span', { text: code }), h('span', { text: code }));
  if (shownKey !== `${f.id}:${code}`) {
    shownKey = `${f.id}:${code}`;
    scramble(readout.children, code);
    replay(ticksG, 'sweep');
  }
  const kids = [
    readout,
    h('p', { class: 'file-name', title: f.name, text: f.name }),
    h('p', { class: 'file-meta', text: `${f.format ? FORMATS[f.format].label : 'Unknown type'}, ${size(f.blob.size)}` }),
  ];
  if (!canRead(f.format)) {
    const sel = h('select', { class: 'pick-as', 'aria-label': 'Open this file as', onchange: (e) => { if (e.target.value) { f.format = e.target.value; draw(); } } },
      h('option', { value: '', text: f.format ? 'Recast can’t convert this. Open as…' : 'Not recognised. Open as…' }),
      ...READABLE.map((id) => h('option', { value: id, text: `${ext(id)}: ${FORMATS[id].label}` })));
    kids.push(sel);
  }
  kids.push(h('button', { type: 'button', class: 'quiet', text: files.length > 1 ? 'Close this file' : 'Choose another file', onclick: () => (files.length > 1 ? close(f) : (close(f), $('#picker').click())) }));
  core.replaceChildren(...kids);
}

function drawTargets() {
  const lit = new Set();
  if (!cur && PRESET) {
    lit.add(0);
    targetsEl.replaceChildren(h('span', { class: 'target target--goal', 'aria-hidden': 'true', style: { '--a': '0deg', '--i': 0 } }, ext(PRESET.to)));
    paintTicks(lit);
    warm(engineFor(PRESET.from, PRESET.to), PRESET.from, PRESET.to);
    return;
  }
  if (!cur || !canRead(cur.format)) { targetsEl.replaceChildren(); paintTicks(lit); return; }
  const f = cur;
  const list = targetsFor(f.format);
  const n = list.length;
  targetsEl.replaceChildren(...list.map((t, i) => {
    const deg = (i / n) * 360;
    lit.add(Math.round((deg / 360) * TICKS) % TICKS);
    const job = f.done.get(t.to);
    return h('button', {
      type: 'button', class: 'target', 'data-to': t.to, 'data-state': job?.state || null,
      style: { '--a': `${deg}deg`, '--i': i },
      'aria-label': `Convert to ${FORMATS[t.to].label}`, title: FORMATS[t.to].label,
      onpointerenter: () => warm(t.engine, f.format, t.to),
      onfocus: () => warm(t.engine, f.format, t.to),
      onclick: (e) => { sparks(e.currentTarget); start(f, t.to); },
    }, ext(t.to));
  }));
  paintTicks(lit);
}

function paintTicks(lit) {
  [...ticksG.children].forEach((l, i) => l.classList.toggle('lit', lit.has(i)));
}

function stateOf(f, to, state) {
  if (f !== cur) return;
  const b = targetsEl.querySelector(`[data-to="${to}"]`);
  if (b) b.dataset.state = state;
}

// ---------------------------------------------------------------- several files at once

function drawRack() {
  const rack = $('#rack');
  rack.hidden = files.length < 2;
  if (rack.hidden) return;
  $('#plates').replaceChildren(...files.map((f) => h('li', { class: `plate${f === cur ? ' current' : ''}` },
    h('button', { type: 'button', 'aria-current': f === cur ? 'true' : null, title: f.name, onclick: () => { cur = f; draw(); } },
      h('span', { class: 'plate-code', text: f.format ? ext(f.format) : '?' }), h('span', { class: 'plate-name', text: f.name })),
    h('button', { type: 'button', class: 'x', 'aria-label': `Close ${f.name}`, onclick: () => close(f) }, '×'))));

  const batch = $('#batch');
  const readable = files.filter((f) => canRead(f.format));
  const parts = [];
  // targets every open file can reach
  let common = null;
  for (const f of readable) {
    const s = new Set(targetsFor(f.format).map((t) => t.to));
    common = common ? new Set([...common].filter((x) => s.has(x))) : s;
  }
  const order = readable.length ? targetsFor(readable[0].format).map((t) => t.to).filter((x) => common.has(x)) : [];
  if (readable.length > 1 && order.length) {
    const sel = h('select', { 'aria-label': 'Format for every file' }, order.map((to) => h('option', { value: to, text: ext(to) })));
    const go = h('button', { type: 'button', class: 'btn', text: `Convert all ${readable.length}`, onclick: () => { for (const f of readable) start(f, sel.value, {}, true); } });
    parts.push(h('span', { text: 'Every file to' }), sel, go);
  }
  const pageable = files.filter((f) => FORMATS[f.format]?.family === 'image' || f.format === 'pdf');
  if (pageable.length > 1 && pageable.length === files.length) {
    parts.push(h('button', { type: 'button', class: 'btn btn--ink', text: `Combine into one PDF`, onclick: () => combine(pageable) }));
  }
  batch.replaceChildren(...parts);
}

// ---------------------------------------------------------------- tickets (results)

const tickets = [];
const tray = $('#tray');
const list = $('#tickets');

function tabNow() {
  const run = tickets.filter((t) => t.state === 'run');
  if (!run.length) return tab(null);
  const p = run.reduce((n, t) => n + (t.p || 0), 0) / run.length;
  tab(p, run.length > 1 ? `${run.length} files` : run[0].el.querySelector('.ticket-name')?.textContent || '');
}

function updateTray() {
  tray.hidden = tickets.length === 0;
  const done = tickets.filter((t) => t.state === 'done');
  $('#save-all').hidden = done.length < 2;
  $('#save-all').textContent = `Save all ${done.length}`;
  $('#save-all').title = 'Save every result in one zip file';
}

function start(f, to, options, quiet) {
  const existing = tickets.find((t) => t.file === f && t.to === to && !options);
  if (existing && existing.state !== 'error') {
    if (!quiet) { existing.el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); flash(existing.el); }
    return existing;
  }
  if (existing) existing.remove(true);
  const t = ticket(f, to);
  t.run(options || {});
  return t;
}

function flash(el) {
  el.animate([{ outline: '3px solid var(--pink)' }, { outline: '3px solid transparent' }], { duration: 900 });
}

function combine(items) {
  const name = items.length ? `${baseName(items[0].name)}-combined.pdf` : 'combined.pdf';
  const t = ticket({ name, blob: new Blob([]), format: null, done: new Map(), id: 0 }, 'pdf', { label: `${plural(items.length, 'file')} combined` });
  t.runWith(async (onProgress) => {
    const r = await combinePdf(items.map((f) => ({ blob: f.blob, format: f.format })), {}, onProgress);
    return { files: [{ name, blob: r.files[0].blob }], notes: [`${plural(items.length, 'page source')}, in the order shown`] };
  });
}

function ticket(f, to, extra = {}) {
  const t = { file: f, to, state: 'run', opts: {}, urls: [], result: null, cancel: null };
  const stub = h('div', { class: 'stub', 'aria-hidden': 'true', text: ext(to) });
  const body = h('div', { class: 'ticket-body' });
  t.el = h('li', { class: 'ticket', 'aria-label': `${extra.label || f.name} as ${FORMATS[to].label}` }, stub, body);
  list.prepend(t.el);
  tickets.unshift(t);
  updateTray();
  if (tickets.length === 1) requestAnimationFrame(() => tray.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));

  const url = (blob) => { const u = URL.createObjectURL(blob); t.urls.push(u); return u; };
  t.remove = (instant, delay = 0) => {
    if (t.gone) return;
    t.gone = true;
    t.cancel?.();
    tickets.splice(tickets.indexOf(t), 1);
    if (f.done.get(to) === t) { f.done.delete(to); stateOf(f, to, ''); }
    const finish = () => { t.urls.forEach(URL.revokeObjectURL); t.el.remove(); updateTray(); tabNow(); };
    if (instant) finish(); else tear(t.el, finish, delay);
  };

  const title = h('p', { class: 'ticket-name', text: extra.label ? `${extra.label}` : `${baseName(f.name)}.${ext(to)}` });

  t.paintRun = () => {
    const meter = h('div', { class: 'meter wait' }, h('i'));
    t.meter = meter;
    body.replaceChildren(title, h('p', { class: 'ticket-meta', text: f.format ? `Converting ${ext(f.format)} to ${ext(to)}` : `Making the ${ext(to)}` }), meter,
      h('div', { class: 'ticket-actions' }, h('button', { type: 'button', class: 'quiet', text: 'Stop', onclick: () => { t.cancel?.(); } })));
  };
  t.progress = (p) => {
    if (p == null || !t.meter) return;
    t.p = p;
    tabNow();
    t.meter.classList.remove('wait');
    t.meter.style.setProperty('--p', p);
    if (f === cur) ring(p);
  };

  t.runWith = async (work) => {
    t.state = 'run';
    t.el.dataset.state = 'run';
    f.done.set(to, t);
    stateOf(f, to, 'run');
    t.paintRun();
    const began = performance.now();
    try {
      const r = await work(t.progress);
      t.result = r;
      t.state = 'done';
      t.ms = performance.now() - began;
      stateOf(f, to, 'done');
      await t.paintDone();
      finished(title.textContent);
    } catch (e) {
      const msg = String(e?.message || e);
      if (msg === 'Cancelled') { t.remove(true); }
      else { t.state = 'error'; stateOf(f, to, 'error'); t.paintError(msg); }
    } finally {
      if (f === cur && ![...cur.done.values()].some((x) => x.state === 'run')) ring(null);
      t.el.dataset.state = t.state;
      updateTray();
      tabNow();
    }
  };

  t.run = (opts) => {
    t.opts = opts;
    t.runWith((onProgress) => {
      const job = convert({ blob: f.blob, name: f.name, from: f.format, to, options: opts, onProgress });
      t.cancel = job.cancel;
      return job.promise;
    });
  };

  t.paintError = (msg) => {
    body.replaceChildren(title, h('p', { class: 'ticket-error', text: msg }),
      h('div', { class: 'ticket-actions' },
        h('button', { type: 'button', class: 'btn', text: 'Try again', onclick: () => t.run(t.opts) }),
        h('button', { type: 'button', class: 'quiet', text: 'Remove', onclick: () => t.remove() })));
  };

  t.paintDone = async () => {
    const r = t.result;
    const total = r.files.reduce((n, x) => n + x.blob.size, 0);
    const outName = r.files.length > 1 ? `${baseName(f.name)}-${ext(to)}.zip` : r.files[0].name;
    title.textContent = outName;
    let compare = '';
    if (f.blob.size && r.files.length === 1) {
      const k = total / f.blob.size;
      compare = k < 0.95 ? `, ${Math.round((1 - k) * 100)}% smaller` : k > 1.05 ? (k >= 2 ? `, ${k.toFixed(1)} times larger` : `, ${Math.round((k - 1) * 100)}% larger`) : ', about the same size';
    }
    const took = t.ms < 1000 ? `${(t.ms / 1000).toFixed(2)} s` : `${(t.ms / 1000).toFixed(1)} s`;
    const meta = (r.files.length > 1 ? `${plural(r.files.length, 'file')} in a zip, ${size(total)}` : `${size(total)}${compare}`) + `, made in ${took}`;
    const preview = h('div', { class: 'preview' });
    const saveBtn = h('button', { type: 'button', class: 'btn btn--ink', text: 'Save', onclick: () => save(r.files, outName) });
    const opts = optionsFor(f.format, to);
    const adjustBtn = opts.length ? h('button', { type: 'button', class: 'quiet', 'aria-expanded': 'false', text: 'Adjust', onclick: () => toggleAdjust() }) : null;
    const actions = h('div', { class: 'ticket-actions' }, saveBtn, adjustBtn, h('button', { type: 'button', class: 'quiet', text: 'Remove', onclick: () => t.remove() }));
    const notes = r.notes.length ? h('ul', { class: 'ticket-notes' }, r.notes.map((n) => h('li', { text: n }))) : null;
    body.replaceChildren(...[preview, title, h('p', { class: 'ticket-meta', text: meta }), notes, actions].filter(Boolean));

    let panel = null;
    function toggleAdjust() {
      if (panel) { panel.remove(); panel = null; adjustBtn.setAttribute('aria-expanded', 'false'); return; }
      const v = { ...t.opts };
      panel = h('form', { class: 'adjust', onsubmit: (e) => { e.preventDefault(); t.run(v); } },
        opts.map((o) => {
          const now = v[o.id] ?? o.default;
          if (o.type === 'range') {
            const out = h('b', { text: String(now) });
            return h('label', {}, h('span', {}, `${o.label} `, out), h('input', { type: 'range', min: o.min, max: o.max, step: o.step || 1, value: now, oninput: (e) => { v[o.id] = +e.target.value; out.textContent = e.target.value; } }));
          }
          return h('label', {}, o.label, h('select', { onchange: (e) => (v[o.id] = e.target.value) }, o.choices.map(([val, text]) => h('option', { value: val, text, selected: String(val) === String(now) }))));
        }),
        h('button', { type: 'submit', class: 'btn', text: 'Convert again' }));
      body.append(panel);
      adjustBtn.setAttribute('aria-expanded', 'true');
    }
    await showPreview(preview, r, to, url);
  };

  return t;
}

const PIC = new Set(['jpg', 'png', 'webp', 'gif', 'avif', 'bmp', 'ico', 'svg']);
const SEE_THROUGH = new Set(['png', 'webp', 'gif', 'avif', 'ico']);
const MOVING = new Set(['mp4', 'webm', 'mov', 'mkv']);
const SOUND = new Set(['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac']);
const TEXTUAL = new Set(['md', 'txt', 'csv', 'tsv', 'json', 'yaml', 'toml', 'xml', 'srt', 'vtt']);

async function showPreview(el, r, to, url) {
  const first = r.files[0];
  const fmt = (first.name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || to;
  const kind = Object.keys(FORMATS).find((id) => FORMATS[id].ext.includes(fmt)) || to;
  const frame = (html) => h('iframe', { sandbox: '', tabindex: '-1', title: 'Preview', srcdoc: `<!doctype html><meta charset="utf-8"><style>body{margin:24px;font:16px/1.5 Georgia,serif;color:#1d2126}table{border-collapse:collapse;font:13px system-ui,sans-serif}td,th{border:1px solid #ccd;padding:3px 6px}img{max-width:100%}pre{white-space:pre-wrap}</style>${html}` });
  try {
    if (PIC.has(kind)) {
      el.classList.toggle('check', SEE_THROUGH.has(kind));
      const img = h('img', { alt: '', src: url(first.blob) });
      el.replaceChildren(img);
      await img.decode().catch(() => el.replaceChildren());
    } else if (MOVING.has(kind)) {
      const v = h('video', { controls: true, muted: true, playsinline: true, preload: 'metadata', src: url(first.blob) });
      v.onerror = () => el.replaceChildren(h('pre', { text: 'This browser can’t play this file, but it saved correctly.' }));
      el.replaceChildren(v);
    } else if (SOUND.has(kind)) {
      el.replaceChildren(h('audio', { controls: true, preload: 'metadata', src: url(first.blob) }));
    } else if (kind === 'pdf') {
      const { canvas } = await pdfThumb(first.blob, 520);
      el.replaceChildren(canvas);
    } else if (kind === 'html') {
      el.replaceChildren(frame(await first.blob.text()));
    } else if (r.preview && (kind === 'docx' || kind === 'xlsx')) {
      el.replaceChildren(frame(r.preview));
    } else if (TEXTUAL.has(kind)) {
      el.replaceChildren(h('pre', { text: (await first.blob.slice(0, 4000).text()) }));
    } else {
      el.remove();
    }
  } catch {
    el.remove();
  }
}

// ---------------------------------------------------------------- saving

async function save(list, name) {
  let blob = list[0].blob, filename = name;
  if (list.length > 1) blob = await zip(list);
  const a = h('a', { href: URL.createObjectURL(blob), download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

$('#save-all').onclick = async () => {
  const all = tickets.filter((t) => t.state === 'done').reverse().flatMap((t) => t.result.files);
  save([{ name: 'x', blob: await zip(all) }], 'recast-files.zip');
};
$('#clear-all').onclick = () => { [...tickets].forEach((t, i) => t.remove(false, Math.min(i, 12) * 45)); };

// ---------------------------------------------------------------- about

function drawAbout() {
  const fams = {};
  for (const id of READABLE) (fams[FORMATS[id].family] ||= []).push(id);
  $('#about-body').replaceChildren(
    h('p', { text: 'Drop a file on the dial, then press the format you want. The result appears below, ready to save. Press Adjust on a result to change its quality or size and convert again.' }),
    h('p', { text: 'Everything happens in this browser tab. Files are never uploaded, and after your first visit Recast works without an internet connection.' }),
    h('h3', { text: 'What it opens' }),
    h('dl', { class: 'fam-list' }, Object.entries(fams).map(([fam, ids]) => h('div', {}, h('dt', { text: FAMILIES[fam] }), h('dd', { class: 'codes', style: { margin: 0 }, text: ids.map(ext).join('  ') })))),
    h('h3', { text: 'Several files' }),
    h('p', { text: 'Open several files to convert them all to one format, or to combine pictures and PDFs into a single PDF, in the order they are listed.' }),
    h('h3', { text: 'Good to know' }),
    h('p', { text: 'Video and sound use your device’s own encoders, so what is available depends on the browser. Chrome and Edge offer the most. Very large videos are limited by your device’s memory.' }),
  );
}
$('#about-btn').onclick = () => { drawAbout(); $('#about').showModal(); };
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });

// ---------------------------------------------------------------- getting files in

$('#picker').onchange = (e) => { add([...e.target.files]); e.target.value = ''; };
let depth = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; $('#veil').hidden = false; dial.classList.add('dragging'); });
addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('dragleave', (e) => { if (hasFiles(e) && !(depth = Math.max(0, depth - 1))) { $('#veil').hidden = true; dial.classList.remove('dragging'); } });
addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  depth = 0;
  $('#veil').hidden = true;
  dial.classList.remove('dragging');
  add([...e.dataTransfer.files]);
});
addEventListener('paste', (e) => {
  const list = [...(e.clipboardData?.files || [])];
  if (list.length) { e.preventDefault(); add(list); }
});
document.querySelectorAll('[data-sample]').forEach((b) => (b.onclick = async () => {
  try {
    const name = b.dataset.sample;
    const r = await fetch(new URL(`samples/${name}`, ROOT));
    if (!r.ok) throw 0;
    add([new File([await r.blob()], name)]);
  } catch { toast('The sample could not be loaded.'); }
}));

// "Open with Recast" from the computer's file manager, once Recast is installed
if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async (params) => {
    if (!params.files?.length) return;
    add(await Promise.all(params.files.map((handle) => handle.getFile())));
  });
}

// files shared to Recast from another app (the phone's share sheet); the service worker keeps them for us
async function takeShared() {
  const params = new URLSearchParams(location.search);
  if (!params.has('shared')) return;
  history.replaceState(null, '', location.pathname);
  try {
    const cache = await caches.open('recast-shared');
    const keys = await cache.keys();
    const list = [];
    for (const req of keys) {
      const res = await cache.match(req);
      list.push(new File([await res.blob()], decodeURIComponent(res.headers.get('x-name') || 'shared-file'), { type: res.headers.get('content-type') || '' }));
      await cache.delete(req);
    }
    if (list.length) add(list);
    else toast('Nothing was shared. Try sharing the file again.');
  } catch { toast('The shared file could not be opened.'); }
}

draw();
takeShared();
magnet(dial, '.target:not(.target--goal)');
hello($('#source-link').href);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register(new URL('sw.js', ROOT), { scope: ROOT.href }).catch(() => {}));
}
