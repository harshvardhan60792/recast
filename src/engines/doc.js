// Documents: Markdown, HTML, Word and plain text, into PDF, Word, HTML, Markdown or plain text.
// Every input is read into clean HTML first, then written out; one reader per input,
// one writer per output, so each pair behaves the same way.

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ------------------------------------------------------------------ read

async function toHtml(blob, from, notes) {
  if (from === 'md') {
    const { marked } = await import('marked');
    return marked.parse(await blob.text(), { gfm: true, breaks: false });
  }
  if (from === 'docx') {
    const mammoth = (await import('mammoth')).default;
    const r = await mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() });
    const lost = new Set(r.messages.filter((m) => m.type === 'warning').map((m) => m.message.replace(/:.*/, '')));
    if (lost.size) notes.push('Some Word styling has no equivalent and was simplified.');
    return r.value;
  }
  if (from === 'txt') {
    const src = (await blob.text()).replace(/\r\n?/g, '\n');
    return src.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('\n');
  }
  return blob.text(); // html
}

// Parse once, drop anything that could run or reach the network, keep the body.
function clean(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,link,meta,iframe,object,embed,noscript,template,form,button,input,select,textarea').forEach((e) => e.remove());
  for (const el of doc.body.querySelectorAll('*')) {
    for (const a of [...el.attributes]) {
      if (a.name.startsWith('on') || a.name === 'style' || a.name === 'class' || a.name === 'id') el.removeAttribute(a.name);
    }
  }
  for (const img of doc.querySelectorAll('img')) if (!/^data:image\//.test(img.getAttribute('src') || '')) img.remove();
  const title = doc.querySelector('title')?.textContent?.trim() || doc.querySelector('h1')?.textContent?.trim() || '';
  return { body: doc.body, title };
}

// ------------------------------------------------------------------ write: HTML, Markdown, text

const PAGE_CSS = `body{max-width:42rem;margin:3rem auto;padding:0 1.25rem;font:17px/1.6 Georgia,'Times New Roman',serif;color:#1c1f24;background:#fff}
h1,h2,h3,h4{font-family:system-ui,sans-serif;line-height:1.2;margin:2em 0 .6em}h1{font-size:2rem;margin-top:0}
pre,code{font:14px/1.5 ui-monospace,Menlo,Consolas,monospace;background:#f2f3f5;border-radius:4px}code{padding:.1em .3em}pre{padding:1rem;overflow:auto}pre code{padding:0;background:none}
table{border-collapse:collapse;width:100%;font-size:15px}th,td{border:1px solid #c9ced6;padding:.4em .6em;text-align:left;vertical-align:top}th{background:#f2f3f5}
blockquote{margin:1.2em 0;padding-left:1em;border-left:3px solid #c9ced6;color:#4a505a}img{max-width:100%;height:auto}a{color:#2b44d4}hr{border:0;border-top:1px solid #c9ced6;margin:2em 0}`;

function writeHtml(body, title) {
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>${esc(title || 'Document')}</title>\n<style>${PAGE_CSS}</style>\n</head>\n<body>\n${body.innerHTML.trim()}\n</body>\n</html>\n`;
}

async function writeMd(body) {
  const TurndownService = (await import('turndown')).default;
  const { gfm } = await import('turndown-plugin-gfm');
  const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*' });
  td.use(gfm);
  return td.turndown(body).trim() + '\n';
}

function writeTxt(body) {
  const out = [];
  const walk = (n, list) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { out.push(c.textContent.replace(/\s+/g, ' ')); continue; }
      if (c.nodeType !== 1) continue;
      const t = c.tagName;
      if (t === 'BR') { out.push('\n'); continue; }
      if (t === 'PRE') { out.push('\n\n' + c.textContent.replace(/\n$/, '') + '\n\n'); continue; }
      if (t === 'UL' || t === 'OL') { walk(c, { ordered: t === 'OL', n: 0 }); out.push('\n'); continue; }
      if (t === 'LI') { out.push('\n' + (list?.ordered ? `${++list.n}. ` : '- ')); walk(c, null); continue; }
      if (t === 'TR') { out.push('\n' + [...c.children].map((x) => x.textContent.trim().replace(/\s+/g, ' ')).join('\t')); continue; }
      if (t === 'IMG') continue;
      const block = /^(P|DIV|H[1-6]|BLOCKQUOTE|TABLE|SECTION|ARTICLE|HEADER|FOOTER|FIGURE|HR)$/.test(t);
      if (block) out.push('\n\n');
      walk(c, list);
      if (block) out.push('\n\n');
    }
  };
  walk(body, null);
  return out.join('').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

// ------------------------------------------------------------------ write: Word

async function imageSize(src) {
  try {
    const blob = await (await fetch(src)).blob();
    const bmp = await createImageBitmap(blob);
    const r = { w: bmp.width, h: bmp.height, type: blob.type };
    bmp.close();
    return r;
  } catch {
    return null;
  }
}

async function writeDocx(body, title) {
  const d = await import('docx');
  const { Document, Packer, Paragraph, TextRun, ExternalHyperlink, HeadingLevel, Table, TableRow, TableCell, WidthType, ImageRun, BorderStyle, LevelFormat, AlignmentType, ShadingType } = d;
  const HEAD = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];
  let instance = 0;

  async function inline(node, fmt = {}) {
    const runs = [];
    for (const c of node.childNodes) {
      if (c.nodeType === 3) {
        const text = fmt.pre ? c.textContent : c.textContent.replace(/\s+/g, ' ');
        if (!text) continue;
        if (fmt.pre) {
          text.split('\n').forEach((line, i) => runs.push(new TextRun({ text: line, break: i ? 1 : 0, font: 'Consolas', size: 19 })));
        } else {
          runs.push(new TextRun({
            text, bold: fmt.b, italics: fmt.i, underline: fmt.u ? {} : undefined, strike: fmt.s,
            font: fmt.code ? 'Consolas' : undefined, size: fmt.code ? 19 : undefined,
            superScript: fmt.sup, subScript: fmt.sub, style: fmt.link ? 'Hyperlink' : undefined,
          }));
        }
        continue;
      }
      if (c.nodeType !== 1) continue;
      const t = c.tagName;
      if (t === 'UL' || t === 'OL') continue; // nested lists become their own paragraphs
      if (t === 'BR') { runs.push(new TextRun({ text: '', break: 1 })); continue; }
      if (t === 'IMG') { const r = await image(c); if (r) runs.push(r); continue; }
      const next = {
        ...fmt,
        b: fmt.b || t === 'B' || t === 'STRONG' || t === 'TH',
        i: fmt.i || t === 'I' || t === 'EM',
        u: fmt.u || t === 'U' || t === 'INS',
        s: fmt.s || t === 'S' || t === 'DEL' || t === 'STRIKE',
        code: fmt.code || t === 'CODE' || t === 'KBD' || t === 'SAMP',
        sup: fmt.sup || t === 'SUP', sub: fmt.sub || t === 'SUB',
        link: fmt.link || (t === 'A' && !!c.getAttribute('href')),
      };
      const kids = await inline(c, next);
      if (t === 'A' && /^(https?:|mailto:)/i.test(c.getAttribute('href') || '')) runs.push(new ExternalHyperlink({ link: c.getAttribute('href'), children: kids }));
      else runs.push(...kids);
    }
    return runs;
  }

  async function image(el) {
    const src = el.getAttribute('src');
    const size = await imageSize(src);
    if (!size) return null;
    const type = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/bmp': 'bmp' }[size.type];
    if (!type) return null;
    const data = new Uint8Array(await (await fetch(src)).arrayBuffer());
    const k = Math.min(1, 600 / size.w);
    return new ImageRun({ type, data, transformation: { width: Math.round(size.w * k), height: Math.round(size.h * k) } });
  }

  async function blocks(node, ctx = {}) {
    const out = [];
    let loose = [];
    const flush = async () => {
      if (!loose.length) return;
      const holder = document.createElement('p');
      loose.forEach((n) => holder.appendChild(n.cloneNode(true)));
      loose = [];
      if (holder.textContent.trim() || holder.querySelector('img,br')) out.push(new Paragraph({ children: await inline(holder), ...ctx.para }));
    };
    for (const c of node.childNodes) {
      const t = c.nodeType === 1 ? c.tagName : null;
      const isBlock = t && /^(P|DIV|H[1-6]|UL|OL|PRE|BLOCKQUOTE|TABLE|HR|SECTION|ARTICLE|HEADER|FOOTER|MAIN|FIGURE|FIGCAPTION|DL|DT|DD|ASIDE|NAV)$/.test(t);
      if (!isBlock) { if (c.nodeType === 1 || c.textContent.trim()) loose.push(c); continue; }
      await flush();
      if (/^H[1-6]$/.test(t)) out.push(new Paragraph({ heading: HEAD[+t[1] - 1], children: await inline(c) }));
      else if (t === 'P' || t === 'FIGCAPTION' || t === 'DT' || t === 'DD') out.push(new Paragraph({ children: await inline(c), ...ctx.para }));
      else if (t === 'PRE') out.push(new Paragraph({ children: await inline(c, { pre: true }), shading: { type: ShadingType.CLEAR, fill: 'F2F3F5' }, spacing: { before: 120, after: 120 } }));
      else if (t === 'HR') out.push(new Paragraph({ children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'C9CED6', space: 1 } } }));
      else if (t === 'BLOCKQUOTE') out.push(...(await blocks(c, { para: { indent: { left: 600 }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: 'C9CED6', space: 12 } } } })));
      else if (t === 'UL' || t === 'OL') out.push(...(await list(c, 0)));
      else if (t === 'TABLE') out.push(await table(c), new Paragraph({ children: [] }));
      else out.push(...(await blocks(c, ctx)));
    }
    await flush();
    return out;
  }

  async function list(el, level) {
    const ordered = el.tagName === 'OL';
    const inst = ++instance;
    const out = [];
    for (const li of el.children) {
      if (li.tagName !== 'LI') continue;
      const sub = [...li.children].filter((x) => x.tagName === 'UL' || x.tagName === 'OL');
      const own = li.cloneNode(true);
      own.querySelectorAll(':scope > ul, :scope > ol').forEach((x) => x.remove());
      own.querySelectorAll(':scope > p').forEach((p) => { p.after(document.createTextNode(' ')); p.replaceWith(...p.childNodes); });
      out.push(new Paragraph({ children: await inline(own), numbering: { reference: ordered ? 'numbers' : 'bullets', level: Math.min(level, 5), instance: ordered ? inst : 0 } }));
      for (const s of sub) out.push(...(await list(s, level + 1)));
    }
    return out;
  }

  async function table(el) {
    const rows = [...el.querySelectorAll('tr')].filter((r) => r.closest('table') === el);
    const cols = Math.max(1, ...rows.map((r) => [...r.children].reduce((n, c) => n + (+c.getAttribute('colspan') || 1), 0)));
    const trs = [];
    for (const r of rows) {
      const cells = [];
      for (const c of r.children) {
        const kids = await blocks(c);
        cells.push(new TableCell({
          children: kids.length ? kids : [new Paragraph({ children: await inline(c, { b: c.tagName === 'TH' }) })],
          columnSpan: +c.getAttribute('colspan') || undefined,
          shading: c.tagName === 'TH' ? { type: ShadingType.CLEAR, fill: 'F2F3F5' } : undefined,
          margins: { top: 60, bottom: 60, left: 100, right: 100 },
        }));
      }
      if (cells.length) trs.push(new TableRow({ children: cells, tableHeader: r.parentElement?.tagName === 'THEAD' }));
    }
    return new Table({ rows: trs, width: { size: 100, type: WidthType.PERCENTAGE }, columnWidths: Array(cols).fill(Math.floor(9000 / cols)) });
  }

  const levels = (ordered) => Array.from({ length: 6 }, (_, i) => ({
    level: i,
    format: ordered ? [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][i % 3] : LevelFormat.BULLET,
    text: ordered ? `%${i + 1}.` : ['•', '◦', '▪'][i % 3],
    alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 720 * (i + 1), hanging: 360 } } },
  }));

  const doc = new Document({
    title: title || undefined,
    creator: 'Recast',
    styles: { default: { document: { run: { font: 'Calibri', size: 22 }, paragraph: { spacing: { after: 140, line: 288 } } } } },
    numbering: { config: [{ reference: 'bullets', levels: levels(false) }, { reference: 'numbers', levels: levels(true) }] },
    sections: [{ children: await blocks(body) }],
  });
  return new Uint8Array(await (await Packer.toBlob(doc)).arrayBuffer());
}

// ------------------------------------------------------------------ write: PDF

let pdfmakeReady = null;
async function pdfmake() {
  pdfmakeReady ||= (async () => {
    const mod = await import('pdfmake/build/pdfmake.js');
    const pm = mod.default || mod;
    globalThis.pdfMake = pm;
    const vfs = await import('pdfmake/build/vfs_fonts.js');
    const files = vfs.default || vfs;
    if (files && typeof files === 'object' && Object.keys(files).some((k) => k.endsWith('.ttf'))) pm.addVirtualFileSystem?.(files);
    return pm;
  })();
  return pdfmakeReady;
}

export async function pdfFromContent(content, opts = {}, wide = false) {
  const pm = await pdfmake();
  const dd = {
    content,
    pageSize: opts.page === 'letter' ? 'LETTER' : 'A4',
    pageOrientation: wide ? 'landscape' : 'portrait',
    pageMargins: [54, 60, 54, 60],
    defaultStyle: { font: 'Roboto', fontSize: 10.5, lineHeight: 1.3, color: '#1c1f24' },
    styles: {
      'html-h1': { fontSize: 22, bold: true, marginBottom: 8 },
      'html-h2': { fontSize: 17, bold: true, marginTop: 10, marginBottom: 6 },
      'html-h3': { fontSize: 14, bold: true, marginTop: 8, marginBottom: 4 },
      'html-h4': { fontSize: 12, bold: true },
      'html-pre': { fontSize: 9, preserveLeadingSpaces: true, background: '#f2f3f5' },
      'html-code': { fontSize: 9.5, background: '#f2f3f5' },
      'html-blockquote': { italics: true, color: '#4a505a', marginLeft: 12 },
      'html-a': { color: '#2b44d4', decoration: 'underline' },
      'html-th': { bold: true, fillColor: '#f2f3f5' },
    },
    footer: (page, count) => (count > 1 ? { text: `${page} / ${count}`, alignment: 'center', fontSize: 8, color: '#8a9099', margin: [0, 24, 0, 0] } : null),
  };
  const out = await pm.createPdf(dd).getBuffer();
  return out instanceof Uint8Array ? out : new Uint8Array(out);
}

async function writePdf(body, opts) {
  const htmlToPdfmake = (await import('html-to-pdfmake')).default;
  // html-to-pdfmake can't draw images it can't size; give each data image a width
  for (const img of body.querySelectorAll('img')) {
    const s = await imageSize(img.src);
    if (s) img.setAttribute('width', String(Math.min(s.w, 480)));
    else img.remove();
  }
  const content = htmlToPdfmake(body.innerHTML, { window, tableAutoSize: true, removeExtraBlanks: true });
  return pdfFromContent(content, opts);
}

// ------------------------------------------------------------------ warming up

export function prepare(from, to) {
  if (from === 'md') import('marked');
  if (from === 'docx') import('mammoth');
  if (to === 'md') { import('turndown'); import('turndown-plugin-gfm'); }
  if (to === 'docx') import('docx');
  if (to === 'pdf') { pdfmake(); import('html-to-pdfmake'); }
}

// ------------------------------------------------------------------ entry

export async function convert({ blob, from, to, options: o = {} }) {
  const notes = [];
  const { body, title } = clean(await toHtml(blob, from, notes));
  let bytes;
  const enc = (s) => new TextEncoder().encode(s);
  switch (to) {
    case 'html': bytes = enc(writeHtml(body, title)); break;
    case 'md': bytes = enc(await writeMd(body)); break;
    case 'txt': bytes = enc(writeTxt(body)); break;
    case 'docx': bytes = await writeDocx(body, title); break;
    case 'pdf':
      bytes = await writePdf(body, o);
      if (/[^\u0000-ԯḀ-῿ -⁯₠-⃏℀-⅏]/.test(body.textContent)) notes.push('Some characters here (for example Chinese, Arabic or emoji) are not in the PDF font and may be missing.');
      break;
    default: throw new Error(`Recast can't make ${to} from ${from}.`);
  }
  return { bytes, notes, preview: body.innerHTML.slice(0, 200000) };
}
