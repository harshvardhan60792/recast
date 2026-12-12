// Zip, tar and .tar.gz, into each other. Folders and file dates are kept.
import { unzipSync, zipSync, gunzipSync, gzipSync } from 'fflate';

const td = new TextDecoder();
const te = new TextEncoder();

function readTar(b) {
  const files = [];
  let p = 0, longName = null, pax = {};
  const str = (o, n) => td.decode(b.subarray(o, o + n)).replace(/\0.*$/s, '');
  while (p + 512 <= b.length) {
    if (b.subarray(p, p + 512).every((x) => x === 0)) break;
    const size = parseInt(str(p + 124, 12).trim() || '0', 8);
    const type = String.fromCharCode(b[p + 156] || 48);
    const mtime = parseInt(str(p + 136, 12).trim() || '0', 8);
    const prefix = str(p + 257, 6).startsWith('ustar') ? str(p + 345, 155) : '';
    let name = longName || pax.path || (prefix ? prefix + '/' : '') + str(p, 100);
    const body = b.subarray(p + 512, p + 512 + size);
    p += 512 + Math.ceil(size / 512) * 512;
    if (type === 'L') { longName = td.decode(body).replace(/\0.*$/s, ''); continue; }
    if (type === 'x') {
      pax = {};
      for (const line of td.decode(body).split('\n')) {
        const m = line.match(/^\d+ ([^=]+)=(.*)$/);
        if (m) pax[m[1]] = m[2];
      }
      continue;
    }
    longName = null; pax = {};
    if (type === '0' || type === '\0' || type === '7') files.push({ name, data: body, mtime: mtime * 1000 });
    else if (type === '5') files.push({ name: name.endsWith('/') ? name : name + '/', data: null, mtime: mtime * 1000 });
  }
  return files;
}

function writeTar(files) {
  const blocks = [];
  const header = (name, size, type, mtime) => {
    const h = new Uint8Array(512);
    const put = (s, o, n) => h.set(te.encode(s).subarray(0, n), o);
    put(name, 0, 100);
    put('0000644\0', 100, 8);
    put('0000000\0', 108, 8);
    put('0000000\0', 116, 8);
    put(size.toString(8).padStart(11, '0') + '\0', 124, 12);
    put(Math.floor(mtime / 1000).toString(8).padStart(11, '0') + '\0', 136, 12);
    put('        ', 148, 8);
    h[156] = type.charCodeAt(0);
    put('ustar\0', 257, 6);
    put('00', 263, 2);
    let sum = 0;
    for (const x of h) sum += x;
    put(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
    return h;
  };
  for (const f of files) {
    const bytes = te.encode(f.name);
    if (bytes.length > 99) {
      // a pax record counts its own length digits: "<len> path=<name>\n"
      const rec = ` path=${f.name}\n`;
      const base = te.encode(rec).length;
      let len = base + String(base).length;
      len = base + String(len).length;
      const body = te.encode(`${len}${rec}`);
      blocks.push(header('PaxHeader', body.length, 'x', f.mtime), body, new Uint8Array((512 - (body.length % 512)) % 512));
    }
    const dir = f.data == null;
    const data = f.data || new Uint8Array(0);
    blocks.push(header(f.name, data.length, dir ? '5' : '0', f.mtime || Date.now()), data, new Uint8Array((512 - (data.length % 512)) % 512));
  }
  blocks.push(new Uint8Array(1024));
  const out = new Uint8Array(blocks.reduce((n, x) => n + x.length, 0));
  let p = 0;
  for (const x of blocks) { out.set(x, p); p += x.length; }
  return out;
}

export async function convert({ blob, from, to }) {
  const b = new Uint8Array(await blob.arrayBuffer());
  let files;
  if (from === 'zip') {
    files = Object.entries(unzipSync(b)).map(([name, data]) => ({ name, data: name.endsWith('/') ? null : data, mtime: Date.now() }));
  } else {
    let raw = b;
    if (from === 'tgz') {
      try { raw = gunzipSync(b); } catch { throw new Error('This .gz file could not be unpacked.'); }
    }
    if (String.fromCharCode(...raw.subarray(257, 262)) !== 'ustar' && from === 'tgz') throw new Error('This .gz holds a single file, not a tar archive.');
    files = readTar(raw);
  }
  let out;
  if (to === 'zip') {
    const tree = {};
    for (const f of files) tree[f.name] = f.data ? [f.data, { mtime: new Date(f.mtime || Date.now()) }] : new Uint8Array(0);
    out = zipSync(tree, { level: 6 });
  } else {
    out = writeTar(files);
    if (to === 'tgz') out = gzipSync(out, { level: 6 });
  }
  const count = files.filter((f) => f.data).length;
  return { bytes: out, notes: [`${count} file${count === 1 ? '' : 's'}`] };
}
