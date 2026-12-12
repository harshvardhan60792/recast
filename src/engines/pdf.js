// PDF in: each page as a picture, or the text it contains. Uses Mozilla's PDF.js.
let lib = null;
async function pdfjs() {
  lib ||= (async () => {
    const m = await import('pdfjs-dist');
    m.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
    return m;
  })();
  return lib;
}

export const prepare = () => pdfjs();

export async function open(blob) {
  const m = await pdfjs();
  try {
    const task = m.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false });
    const doc = await task.promise;
    doc.close = () => task.destroy(); // PDF.js 6 tears down through the loading task
    return doc;
  } catch (e) {
    if (e?.name === 'PasswordException') throw new Error('This PDF is locked with a password. Recast can’t open locked PDFs.');
    throw new Error('This PDF could not be read. The file may be damaged.');
  }
}

async function text(doc, progress) {
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    let s = '';
    for (const it of tc.items) s += it.str + (it.hasEOL ? '\n' : '');
    pages.push(s.replace(/[ \t]+\n/g, '\n').trim());
    page.cleanup();
    progress(i / doc.numPages);
  }
  return pages.join('\n\n\f\n\n') + '\n';
}

async function pictures(doc, to, o, progress, name) {
  const scale = +o.scale || 2;
  const files = [];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const pad = String(doc.numPages).length;
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale });
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, canvas, viewport: vp }).promise;
    const blob = await new Promise((r) => canvas.toBlob(r, to === 'jpg' ? 'image/jpeg' : 'image/png', 0.9));
    files.push({ name: doc.numPages > 1 ? `${name}-page-${String(i).padStart(pad, '0')}.${to}` : `${name}.${to}`, blob });
    page.cleanup();
    progress(i / doc.numPages);
  }
  canvas.width = canvas.height = 0;
  return files;
}

export async function convert({ blob, to, options: o = {}, progress, stem }) {
  const doc = await open(blob);
  try {
    if (to === 'txt') {
      const t = await text(doc, progress);
      const notes = t.trim().length < 20 ? ['Almost no text was found. This PDF may be scanned pictures of pages.'] : [];
      return { bytes: new TextEncoder().encode(t), notes };
    }
    const files = await pictures(doc, to, o, progress, stem);
    return { files, notes: [`${doc.numPages} page${doc.numPages === 1 ? '' : 's'}`] };
  } finally {
    doc.close();
  }
}
