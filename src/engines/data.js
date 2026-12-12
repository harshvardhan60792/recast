// JSON, YAML, TOML and XML, into each other; JSON lists of records into CSV or Excel.
const text = (blob) => blob.text();
const enc = (s) => new TextEncoder().encode(s);

async function parse(blob, from) {
  const src = await text(blob);
  switch (from) {
    case 'json': return JSON.parse(src);
    case 'yaml': return (await import('yaml')).parse(src);
    case 'toml': return (await import('smol-toml')).parse(src);
    case 'xml': {
      const { XMLParser } = await import('fast-xml-parser');
      return new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', parseTagValue: true, trimValues: true }).parse(src);
    }
  }
}

// TOML has no null and needs a table at the top
function tomlSafe(v, notes) {
  if (v === null) { notes.add('TOML has no empty value, so empty fields were left out.'); return undefined; }
  if (Array.isArray(v)) return v.map((x) => tomlSafe(x, notes)).filter((x) => x !== undefined);
  if (v instanceof Date || typeof v !== 'object') return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    const y = tomlSafe(x, notes);
    if (y !== undefined) out[k] = y;
  }
  return out;
}

// a JSON document → rows: find the list of records, flatten nested fields as "a.b"
function records(data) {
  let list = Array.isArray(data) ? data : Object.values(data || {}).find(Array.isArray);
  if (!list) list = [data];
  const flat = (o, pre = '', out = {}) => {
    for (const [k, v] of Object.entries(o)) {
      const key = pre ? `${pre}.${k}` : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, key, out);
      else out[key] = Array.isArray(v) ? JSON.stringify(v) : v;
    }
    return out;
  };
  const rows = list.map((x) => (x && typeof x === 'object' ? flat(x) : { value: x }));
  const cols = [...new Set(rows.flatMap(Object.keys))];
  return [cols, ...rows.map((r) => cols.map((c) => r[c] ?? null))];
}

export async function convert({ blob, from, to, options: o = {} }) {
  const data = await parse(blob, from);
  const notes = new Set();
  let out;
  switch (to) {
    case 'json': out = JSON.stringify(data, null, 2) + '\n'; break;
    case 'yaml': out = (await import('yaml')).stringify(data); break;
    case 'toml': {
      let v = tomlSafe(data, notes);
      if (Array.isArray(v) || typeof v !== 'object') { v = { items: v }; notes.add('TOML needs named fields at the top, so the list is under “items”.'); }
      out = (await import('smol-toml')).stringify(v) + '\n';
      break;
    }
    case 'xml': {
      const { XMLBuilder } = await import('fast-xml-parser');
      let v = data;
      const keys = v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).filter((k) => !k.startsWith('?')) : [];
      if (keys.length !== 1) v = { root: Array.isArray(v) ? { item: v } : v };
      out = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLBuilder({ ignoreAttributes: false, attributeNamePrefix: '@', format: true, indentBy: '  ', suppressEmptyNode: true }).build(v);
      break;
    }
    case 'csv': {
      const Papa = (await import('papaparse')).default;
      out = Papa.unparse(records(data));
      break;
    }
    case 'xlsx': {
      const writeExcelFile = (await import('write-excel-file/universal')).default;
      const rows = records(data).map((r) => r.map((c) => (c === undefined ? null : c)));
      return { bytes: new Uint8Array(await writeExcelFile(rows).toArrayBuffer()), notes: [...notes] };
    }
    default: throw new Error(`Recast can't make ${to} from ${from}.`);
  }
  return { bytes: enc(out), notes: [...notes] };
}
