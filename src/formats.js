// What Recast reads, what it writes, and how it recognises a file.
// Kept free of heavy imports so the page can sniff a file the moment it lands.

export const FAMILIES = {
  image: 'Picture',
  video: 'Video',
  audio: 'Sound',
  document: 'Document',
  sheet: 'Table',
  data: 'Data',
  subtitle: 'Subtitles',
  archive: 'Archive',
};

const f = (family, label, ext, mime) => ({ family, label, ext, mime });

export const FORMATS = {
  // pictures
  jpg: f('image', 'JPEG picture', ['jpg', 'jpeg', 'jfif'], 'image/jpeg'),
  png: f('image', 'PNG picture', ['png'], 'image/png'),
  webp: f('image', 'WebP picture', ['webp'], 'image/webp'),
  avif: f('image', 'AVIF picture', ['avif'], 'image/avif'),
  heic: f('image', 'HEIC photo', ['heic', 'heif'], 'image/heic'),
  gif: f('image', 'GIF', ['gif'], 'image/gif'),
  bmp: f('image', 'Bitmap', ['bmp'], 'image/bmp'),
  tiff: f('image', 'TIFF picture', ['tiff', 'tif'], 'image/tiff'),
  ico: f('image', 'Icon', ['ico'], 'image/x-icon'),
  svg: f('image', 'SVG drawing', ['svg'], 'image/svg+xml'),
  // video
  mp4: f('video', 'MP4 video', ['mp4', 'm4v'], 'video/mp4'),
  mov: f('video', 'QuickTime video', ['mov', 'qt'], 'video/quicktime'),
  webm: f('video', 'WebM video', ['webm'], 'video/webm'),
  mkv: f('video', 'Matroska video', ['mkv'], 'video/x-matroska'),
  // sound
  mp3: f('audio', 'MP3 audio', ['mp3'], 'audio/mpeg'),
  wav: f('audio', 'WAV audio', ['wav'], 'audio/wav'),
  m4a: f('audio', 'M4A audio', ['m4a'], 'audio/mp4'),
  aac: f('audio', 'AAC audio', ['aac'], 'audio/aac'),
  ogg: f('audio', 'Ogg audio', ['ogg', 'oga', 'opus'], 'audio/ogg'),
  flac: f('audio', 'FLAC audio', ['flac'], 'audio/flac'),
  // documents
  pdf: f('document', 'PDF document', ['pdf'], 'application/pdf'),
  docx: f('document', 'Word document', ['docx'], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
  md: f('document', 'Markdown', ['md', 'markdown'], 'text/markdown'),
  html: f('document', 'Web page', ['html', 'htm'], 'text/html'),
  txt: f('document', 'Plain text', ['txt', 'text', 'log'], 'text/plain'),
  // tables
  xlsx: f('sheet', 'Excel workbook', ['xlsx'], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
  csv: f('sheet', 'CSV table', ['csv'], 'text/csv'),
  tsv: f('sheet', 'TSV table', ['tsv', 'tab'], 'text/tab-separated-values'),
  // data
  json: f('data', 'JSON', ['json'], 'application/json'),
  yaml: f('data', 'YAML', ['yaml', 'yml'], 'application/yaml'),
  toml: f('data', 'TOML', ['toml'], 'application/toml'),
  xml: f('data', 'XML', ['xml'], 'application/xml'),
  // subtitles
  srt: f('subtitle', 'SubRip subtitles', ['srt'], 'application/x-subrip'),
  vtt: f('subtitle', 'WebVTT subtitles', ['vtt'], 'text/vtt'),
  // archives
  zip: f('archive', 'Zip archive', ['zip'], 'application/zip'),
  tar: f('archive', 'Tar archive', ['tar'], 'application/x-tar'),
  tgz: f('archive', 'Gzipped tar', ['tar.gz', 'tgz'], 'application/gzip'),
};

// Which engine handles a pair. Order matters: the first targets are the ones most people want,
// and the dial shows them in this order, clockwise from the top.
const IMG_OUT = ['jpg', 'png', 'webp', 'pdf', 'avif', 'gif', 'tiff', 'bmp', 'ico'];
const VIDEO_OUT = ['mp4', 'webm', 'gif', 'mp3', 'mov', 'mkv', 'm4a', 'wav', 'ogg'];
const AUDIO_OUT = ['mp3', 'wav', 'm4a', 'ogg', 'flac'];
const DOC_OUT = ['pdf', 'docx', 'html', 'md', 'txt'];
const SHEET_OUT = ['xlsx', 'csv', 'json', 'pdf', 'html', 'md', 'tsv'];
const DATA_OUT = ['json', 'yaml', 'toml', 'xml'];

const ROUTES = {};
const add = (from, tos, engine) => {
  for (const to of tos) if (to !== from) (ROUTES[from] ||= []).push({ to, engine });
};
for (const x of ['jpg', 'png', 'webp', 'avif', 'heic', 'bmp', 'tiff', 'ico', 'svg']) add(x, IMG_OUT, 'image');
add('gif', ['mp4', 'webm', ...IMG_OUT], 'image');
for (const x of ['mp4', 'mov', 'webm', 'mkv']) add(x, VIDEO_OUT, 'media');
for (const x of ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac']) add(x, AUDIO_OUT, 'media');
for (const x of ['md', 'html', 'docx', 'txt']) add(x, DOC_OUT, 'doc');
add('pdf', ['png', 'jpg', 'txt'], 'pdf');
for (const x of ['xlsx', 'csv', 'tsv']) add(x, SHEET_OUT, 'sheet');
add('json', ['yaml', 'toml', 'xml', 'csv', 'xlsx'], 'data');
for (const x of ['yaml', 'toml', 'xml']) add(x, DATA_OUT, 'data');
add('srt', ['vtt', 'txt'], 'subs');
add('vtt', ['srt', 'txt'], 'subs');
add('zip', ['tgz', 'tar'], 'archive');
add('tar', ['zip', 'tgz'], 'archive');
add('tgz', ['zip', 'tar'], 'archive');
// gif → video is done by the media engine
for (const r of ROUTES.gif) if (r.to === 'mp4' || r.to === 'webm') r.engine = 'media';
// pictures from a video's first frame are not offered: Recast keeps to conversions that keep the content

export const targetsFor = (from) => ROUTES[from] || [];
export const engineFor = (from, to) => targetsFor(from).find((r) => r.to === to)?.engine;
export const canRead = (id) => !!ROUTES[id];
export const ext = (id) => FORMATS[id]?.ext[0] ?? id;
export const READABLE = Object.keys(ROUTES);
export const WRITABLE = [...new Set(Object.values(ROUTES).flat().map((r) => r.to))];

// ---------------------------------------------------------------- recognising a file

const at = (b, off, hex) => {
  for (let i = 0; i < hex.length / 2; i++) if (b[off + i] !== parseInt(hex.substr(i * 2, 2), 16)) return false;
  return true;
};
const ascii = (b, off, len) => String.fromCharCode(...b.subarray(off, off + len));

function zipNames(b) {
  // read the central directory of a zip to find out what's inside (docx, xlsx, or a plain zip)
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return [];
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const names = [];
  const td = new TextDecoder();
  for (let i = 0; i < count && p + 46 <= b.length && dv.getUint32(p, true) === 0x02014b50; i++) {
    const n = dv.getUint16(p + 28, true), x = dv.getUint16(p + 30, true), c = dv.getUint16(p + 32, true);
    names.push(td.decode(b.subarray(p + 46, p + 46 + n)));
    p += 46 + n + x + c;
  }
  return names;
}

function isoBrand(b) {
  if (ascii(b, 4, 4) !== 'ftyp') return null;
  const size = Math.min(new DataView(b.buffer, b.byteOffset).getUint32(0), 64);
  const brands = [ascii(b, 8, 4)];
  for (let i = 16; i + 4 <= size; i += 4) brands.push(ascii(b, i, 4));
  return brands;
}

function sniffBinary(b, name) {
  if (at(b, 0, 'ffd8ff')) return 'jpg';
  if (at(b, 0, '89504e470d0a1a0a')) return 'png';
  if (ascii(b, 0, 4) === 'GIF8') return 'gif';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WAVE') return 'wav';
  if (at(b, 0, '424d') && b.length > 26 && b[14] >= 12 && b[15] === 0) return 'bmp';
  if (at(b, 0, '00000100') && b[4] > 0) return 'ico';
  if (at(b, 0, '49492a00') || at(b, 0, '4d4d002a')) return 'tiff';
  if (ascii(b, 0, 5) === '%PDF-') return 'pdf';
  if (ascii(b, 0, 4) === 'fLaC') return 'flac';
  if (ascii(b, 0, 4) === 'OggS') return 'ogg';
  if (ascii(b, 0, 3) === 'ID3') return 'mp3';
  if (ascii(b, 257, 5) === 'ustar') return 'tar';
  if (at(b, 0, '1f8b')) return /\.(tar\.gz|tgz)$/i.test(name) ? 'tgz' : 'tgz';
  if (at(b, 0, '1a45dfa3')) return ascii(b, 0, 64).includes('webm') ? 'webm' : 'mkv';
  const brands = isoBrand(b);
  if (brands) {
    const [major] = brands;
    if (major === 'avif' || major === 'avis') return 'avif';
    if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis'].includes(major)) return 'heic';
    if (major === 'mif1' || major === 'msf1') return brands.includes('avif') ? 'avif' : 'heic';
    if (major === 'qt  ') return 'mov';
    if (major.startsWith('M4A') || major === 'M4B ') return 'm4a';
    return /\.m4a$/i.test(name) ? 'm4a' : 'mp4';
  }
  if (['moov', 'mdat', 'wide', 'free'].includes(ascii(b, 4, 4))) return 'mov';
  if (at(b, 0, '504b0304')) {
    const names = zipNames(b);
    if (names.includes('word/document.xml')) return 'docx';
    if (names.includes('xl/workbook.xml')) return 'xlsx';
    return 'zip';
  }
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return 'aac'; // ADTS, layer bits 00
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return 'mp3';
  return null;
}

function looksBinary(b) {
  const n = Math.min(b.length, 4096);
  let odd = 0;
  for (let i = 0; i < n; i++) {
    const c = b[i];
    if (c === 0) return true;
    if (c < 9 || (c > 13 && c < 32 && c !== 27)) odd++;
  }
  return odd > n * 0.02;
}

function sniffText(text, extn) {
  const t = text.replace(/^\ufeff/, '').trimStart();
  const head = t.slice(0, 2000);
  if (/^WEBVTT/.test(t)) return 'vtt';
  if (/^\d+\s*\r?\n\d{1,2}:\d\d:\d\d[,.]\d{1,3}\s*-->/.test(t)) return 'srt';
  if (/^<svg[\s>]/i.test(head) || /^<\?xml[^>]*>\s*(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'svg';
  if (/^<!doctype html|^<html[\s>]/i.test(head)) return 'html';
  if (/^</.test(t) && extn !== 'md') {
    if (/<svg[\s>]/i.test(head.slice(0, 600))) return 'svg';
    if (/<(html|body|head|div|p|h1)[\s>]/i.test(head)) return 'html';
    return 'xml';
  }
  if (/^[[{]/.test(t)) {
    try { JSON.parse(text); return 'json'; } catch {}
  }
  return null;
}

/**
 * Work out what a file is. Content wins over the file name; the name is the tie-breaker
 * for text formats that look alike (Markdown, YAML, TOML, CSV, plain text).
 */
export function detect(bytes, name = '') {
  const lower = name.toLowerCase();
  const extn = lower.endsWith('.tar.gz') ? 'tar.gz' : (lower.match(/\.([a-z0-9]+)$/) || [])[1] || '';
  const byExt = Object.keys(FORMATS).find((id) => FORMATS[id].ext.includes(extn)) || null;
  const b = bytes.subarray(0, 65536);
  if (!b.length) return null;

  const bin = sniffBinary(bytes.length > 65536 && b[0] === 0x50 ? bytes : b, lower);
  if (bin) {
    // a .opus is an Ogg file; keep the name's word for families that share a container
    if (bin === 'mp4' && byExt === 'm4a') return 'm4a';
    return bin;
  }
  if (looksBinary(b)) return byExt; // something binary we have no signature for: trust the name

  const text = new TextDecoder('utf-8', { fatal: false }).decode(b.subarray(0, 16384));
  const sniffed = sniffText(text, extn);
  if (sniffed) return sniffed;
  if (byExt && FORMATS[byExt].family !== 'image') return byExt;

  // no name to go by: guess from the shape of the text
  const lines = text.split(/\r?\n/).filter(Boolean).slice(0, 20);
  if (lines.length > 1) {
    const tabs = lines.map((l) => l.split('\t').length);
    if (tabs[0] > 1 && tabs.every((n) => n === tabs[0])) return 'tsv';
    const commas = lines.map((l) => l.split(',').length);
    if (commas[0] > 1 && commas.filter((n) => n === commas[0]).length >= lines.length * 0.8) return 'csv';
  }
  if (/^(#{1,6} |\* |- |> |```)/m.test(text)) return 'md';
  return 'txt';
}

export function baseName(name) {
  return name.replace(/\.(tar\.gz|[a-z0-9]{1,8})$/i, '') || 'file';
}
