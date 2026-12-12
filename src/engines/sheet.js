// Tables: Excel, CSV and TSV into each other, and into JSON, a web page, Markdown or PDF.
import { pdfFromContent } from './doc.js';

const cell = (v) => (v instanceof Date ? v.toISOString().replace(/T00:00:00\.000Z$/, '') : v);

export async function prepare(from, to) {
  if (from === 'xlsx') import('read-excel-file/browser');
  else import('papaparse');
  if (to === 'xlsx') import('write-excel-file/browser');
  if (to === 'pdf') (await import('./doc.js')).prepare('html', 'pdf');
}

async function read(blob, from) {
  if (from === 'xlsx') {
    const readExcelFile = (await import('read-excel-file/browser')).default;
    const sheets = await readExcelFile(blob);
    return sheets.map((s) => ({ name: s.sheet, rows: s.data.map((r) => r.map(cell)) }));
  }
  const Papa = (await import('papaparse')).default;
  const src = await blob.text();
  const r = Papa.parse(src, { delimiter: from === 'tsv' ? '\t' : '', dynamicTyping: true, skipEmptyLines: 'greedy' });
  return [{ name: 'Sheet1', rows: r.data }];
}

function header(rows) {
  const h = rows[0] || [];
  const ok = h.length && h.every((x) => typeof x === 'string' && x.trim()) && new Set(h).size === h.length;
  return ok ? h : h.map((_, i) => `column${i + 1}`);
}

const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const mdCell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

export async function convert({ blob, from, to, options: o = {}, stem }) {
  let sheets = await read(blob, from);
  sheets = sheets.filter((s) => s.rows.length);
  if (!sheets.length) throw new Error('This table is empty.');
  const enc = (s) => new TextEncoder().encode(s);
  const many = sheets.length > 1;
  const notes = many ? [`${sheets.length} sheets`] : [];
  const safe = (n) => n.replace(/[\\/:*?"<>|]+/g, '-');
  const preview = '<table>' + sheets[0].rows.slice(0, 40).map((r, i) => '<tr>' + r.slice(0, 12).map((c) => (i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`)).join('') + '</tr>').join('') + '</table>';

  switch (to) {
    case 'csv':
    case 'tsv': {
      const Papa = (await import('papaparse')).default;
      const files = sheets.map((s) => ({
        name: many ? `${stem}-${safe(s.name)}.${to}` : `${stem}.${to}`,
        blob: new Blob([Papa.unparse(s.rows, { delimiter: to === 'tsv' ? '\t' : ',' })]),
      }));
      if (many) notes.push(`Each sheet is its own ${to.toUpperCase()} file.`);
      return { files, notes, preview };
    }
    case 'xlsx': {
      const writeExcelFile = (await import('write-excel-file/browser')).default;
      const data = sheets.map((s) => ({ sheet: s.name.slice(0, 31), data: s.rows.map((r) => r.map((c) => (c === '' || c === undefined ? null : c))) }));
      const out = await writeExcelFile(data.length === 1 ? data[0].data : data).toBlob();
      return { bytes: new Uint8Array(await out.arrayBuffer()), notes, preview };
    }
    case 'json': {
      const obj = (s) => {
        const h = header(s.rows);
        return s.rows.slice(1).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] ?? null])));
      };
      const out = many ? Object.fromEntries(sheets.map((s) => [s.name, obj(s)])) : obj(sheets[0]);
      return { bytes: enc(JSON.stringify(out, null, 2) + '\n'), notes, preview };
    }
    case 'md': {
      const md = sheets.map((s) => {
        const w = Math.max(...s.rows.map((r) => r.length));
        const row = (r) => '| ' + Array.from({ length: w }, (_, i) => mdCell(r[i])).join(' | ') + ' |';
        return (many ? `## ${s.name}\n\n` : '') + [row(s.rows[0]), '|' + ' --- |'.repeat(w), ...s.rows.slice(1).map(row)].join('\n');
      });
      return { bytes: enc(md.join('\n\n') + '\n'), notes, preview };
    }
    case 'html': {
      const t = sheets.map((s) => (many ? `<h2>${esc(s.name)}</h2>` : '') + '<table>' + s.rows.map((r, i) => '<tr>' + r.map((c) => (i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`)).join('') + '</tr>').join('') + '</table>');
      const html = `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(stem)}</title>
<style>body{font:14px/1.45 system-ui,sans-serif;margin:2rem;color:#1c1f24}table{border-collapse:collapse;margin-bottom:2rem}th,td{border:1px solid #c9ced6;padding:.35em .6em;text-align:left;white-space:nowrap}th{background:#f2f3f5;position:sticky;top:0}tr:nth-child(even) td{background:#fafbfc}</style></head>
<body>${t.join('\n')}</body></html>\n`;
      return { bytes: enc(html), notes, preview };
    }
    case 'pdf': {
      const content = [];
      let wide = false;
      for (const s of sheets) {
        const w = Math.max(...s.rows.map((r) => r.length));
        if (w > 6) wide = true;
        if (many) content.push({ text: s.name, fontSize: 14, bold: true, margin: [0, content.length ? 16 : 0, 0, 6] });
        content.push({
          table: { headerRows: 1, widths: Array(w).fill('auto'), body: s.rows.map((r, i) => Array.from({ length: w }, (_, j) => ({ text: String(r[j] ?? ''), bold: i === 0, fillColor: i === 0 ? '#f2f3f5' : null }))) },
          layout: { hLineColor: '#c9ced6', vLineColor: '#c9ced6', hLineWidth: () => 0.5, vLineWidth: () => 0.5 },
          fontSize: w > 10 ? 7 : 8.5,
        });
      }
      return { bytes: await pdfFromContent(content, o, wide), notes, preview };
    }
  }
  throw new Error(`Recast can't make ${to} from ${from}.`);
}
