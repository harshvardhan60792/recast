// Sends each job to its engine: a worker for the heavy ones, the page itself for the
// ones that need the DOM (documents, PDF pages, spreadsheets).
import { FORMATS, engineFor, baseName, ext } from './formats.js';

const IN_WORKER = new Set(['image', 'media', 'archive', 'data', 'subs']);
const ON_PAGE = {
  doc: () => import('./engines/doc.js'),
  pdf: () => import('./engines/pdf.js'),
  sheet: () => import('./engines/sheet.js'),
};
const pageMods = {};
const loadPage = (e) => (pageMods[e] ||= ON_PAGE[e]());

const workers = {};
let seq = 0;
const pending = new Map();

function worker(engine) {
  if (workers[engine]) return workers[engine];
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module', name: `recast-${engine}` });
  w.onmessage = ({ data: m }) => {
    const job = pending.get(m.id);
    if (!job) return;
    if (m.type === 'progress') return job.onProgress?.(m.p);
    pending.delete(m.id);
    if (m.type === 'done') job.resolve({ files: m.files, notes: m.notes });
    else job.reject(new Error(m.message));
  };
  w.onerror = (e) => {
    e.preventDefault?.();
    for (const [id, job] of pending) if (job.engine === engine) { pending.delete(id); job.reject(new Error('The converter stopped unexpectedly. Try again; very large files can run out of memory.')); }
    delete workers[engine];
  };
  return (workers[engine] = w);
}

/** Start loading an engine before it's needed, so the click feels instant. */
const warmed = new Set();
export function warm(engine, from, to) {
  if (!engine) return;
  const key = `${engine}:${from}:${to}`;
  if (warmed.has(key)) return;
  warmed.add(key);
  if (IN_WORKER.has(engine)) worker(engine).postMessage({ type: 'warm', engine, from, to });
  else loadPage(engine).then((m) => m.prepare?.(from, to)).catch(() => {});
}

function viaWorker(engine, message, onProgress) {
  const id = ++seq;
  let cancel;
  const promise = new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress, engine });
    worker(engine).postMessage({ ...message, id, engine });
    cancel = () => {
      if (!pending.has(id)) return;
      pending.delete(id);
      if (engine === 'media') workers.media?.postMessage({ type: 'cancel', engine });
      else { workers[engine]?.terminate(); delete workers[engine]; }
      reject(new Error('Cancelled'));
    };
  });
  return { promise, cancel };
}

// SVG can only be drawn on the page; rasterise it here, then treat it as a PNG.
async function rasterSvg(blob) {
  const text = await blob.text();
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const svg = doc.documentElement;
  if (svg.nodeName !== 'svg') throw new Error('This SVG could not be read.');
  const vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
  let w = parseFloat(svg.getAttribute('width')) || vb[2] || 1024;
  let h = parseFloat(svg.getAttribute('height')) || vb[3] || 1024;
  const k = Math.max(1, 1024 / Math.max(w, h));
  w = Math.round(w * k); h = Math.round(h * k);
  svg.setAttribute('width', w);
  svg.setAttribute('height', h);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return await new Promise((r) => c.toBlob(r, 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Convert one file. Returns { promise, cancel }; the promise gives
 * { files: [{ name, blob }], notes: [] }.
 */
export function convert({ blob, name, from, to, options = {}, onProgress }) {
  const engine = engineFor(from, to);
  if (!engine) return { promise: Promise.reject(new Error(`Recast can't make ${ext(to)} from ${ext(from)}.`)), cancel() {} };
  const stem = baseName(name);
  const finish = (r) => ({
    notes: r.notes || [],
    files: r.files.map((f, i) => ({ name: f.name || `${stem}.${ext(to)}`, blob: f.blob, index: i })),
    preview: r.preview,
  });

  if (IN_WORKER.has(engine)) {
    let cancelled = false;
    let inner = { cancel() {} };
    const promise = (async () => {
      let src = blob, srcFrom = from;
      if (from === 'svg') { src = await rasterSvg(blob); srcFrom = 'png'; }
      if (cancelled) throw new Error('Cancelled');
      inner = viaWorker(engine, { type: 'job', job: { blob: src, from: srcFrom, to, options, stem } }, onProgress);
      return finish(await inner.promise);
    })();
    return { promise, cancel: () => { cancelled = true; inner.cancel(); } };
  }

  let cancelled = false;
  const promise = (async () => {
    const mod = await loadPage(engine);
    const r = await mod.convert({ blob, from, to, options, stem, progress: (p) => !cancelled && onProgress?.(p) });
    if (cancelled) throw new Error('Cancelled');
    const files = r.files || [{ blob: new Blob([r.bytes], { type: FORMATS[to].mime }) }];
    return finish({ ...r, files });
  })();
  return { promise, cancel: () => { cancelled = true; } };
}

/** Several pictures and PDFs, in order, as the pages of one PDF. */
export function combinePdf(items, options, onProgress) {
  return (async () => {
    const list = [];
    for (const it of items) {
      if (it.format === 'svg') list.push({ blob: await rasterSvg(it.blob), format: 'png' });
      else list.push({ blob: it.blob, format: it.format });
    }
    const job = viaWorker('image', { type: 'job', combine: true, items: list, options }, onProgress);
    return job.promise;
  })();
}

/** Render the first page of a PDF small, for a preview. */
export async function pdfThumb(blob, width = 360) {
  const { open } = await loadPage('pdf');
  const doc = await open(blob);
  try {
    const page = await doc.getPage(1);
    const vp1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: width / vp1.width });
    const c = document.createElement('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, canvas: c, viewport: vp }).promise;
    return { canvas: c, pages: doc.numPages };
  } finally {
    doc.close();
  }
}

export async function zip(files) {
  const { zipSync } = await import('fflate');
  const tree = {};
  const seen = new Set();
  for (const f of files) {
    let n = f.name, i = 2;
    while (seen.has(n.toLowerCase())) n = f.name.replace(/(\.[^.]+)?$/, `-${i++}$1`);
    seen.add(n.toLowerCase());
    const stored = /\.(png|jpe?g|webp|avif|gif|mp4|webm|mov|mkv|mp3|m4a|ogg|flac|zip|tgz|gz|docx|xlsx|pdf)$/i.test(n);
    tree[n] = [new Uint8Array(await f.blob.arrayBuffer()), { level: stored ? 0 : 6 }];
  }
  return new Blob([zipSync(tree)], { type: 'application/zip' });
}
