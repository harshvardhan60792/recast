// Pictures. Runs inside a worker: decoding and encoding never block the page.
// The browser's own decoders do most of the work; small libraries fill the gaps
// (HEIC, TIFF, AVIF and WebP encoding where the browser can't, GIF, ICO, BMP).
import { FORMATS } from '../formats.js';

const mimeOf = (id) => FORMATS[id].mime;

// ------------------------------------------------------------------ decode

async function decodeIco(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = dv.getUint16(4, true);
  let best = null;
  for (let i = 0; i < n; i++) {
    const e = 6 + i * 16;
    const w = bytes[e] || 256, size = dv.getUint32(e + 8, true), off = dv.getUint32(e + 12, true);
    if (!best || w > best.w) best = { w, size, off };
  }
  if (!best) throw new Error('This icon file has no pictures in it.');
  const img = bytes.subarray(best.off, best.off + best.size);
  if (img[0] === 0x89 && img[1] === 0x50) return createImageBitmap(new Blob([img], { type: 'image/png' }));
  // a BMP without its file header, twice as tall (picture + mask): give it a header and half the height
  const h = new DataView(img.buffer, img.byteOffset, img.byteLength);
  const hdr = h.getUint32(0, true), bpp = h.getUint16(14, true), colors = h.getUint32(32, true);
  const palette = bpp <= 8 ? (colors || 1 << bpp) * 4 : 0;
  const fixed = img.slice();
  new DataView(fixed.buffer).setInt32(8, h.getInt32(8, true) / 2, true);
  const file = new Uint8Array(14 + fixed.length);
  const f = new DataView(file.buffer);
  file[0] = 0x42; file[1] = 0x4d;
  f.setUint32(2, file.length, true);
  f.setUint32(10, 14 + hdr + palette, true);
  file.set(fixed, 14);
  return createImageBitmap(new Blob([file], { type: 'image/bmp' }));
}

async function decodeTiff(bytes) {
  const UTIF = (await import('utif2')).default;
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const ifds = UTIF.decode(buf);
  const page = ifds.find((p) => p.t256 && p.t257) || ifds[0];
  if (!page) throw new Error('This TIFF has no picture in it.');
  UTIF.decodeImage(buf, page, ifds);
  const rgba = new Uint8ClampedArray(UTIF.toRGBA8(page));
  return createImageBitmap(new ImageData(rgba, page.width, page.height));
}

async function decodeHeic(blob) {
  try {
    return await createImageBitmap(blob); // Safari reads HEIC itself
  } catch {
    const { heicTo } = await import('heic-to/next');
    return heicTo({ blob, type: 'bitmap' });
  }
}

export async function decode(blob, from) {
  if (from === 'heic') return decodeHeic(blob);
  if (from === 'tiff') return decodeTiff(new Uint8Array(await blob.arrayBuffer()));
  try {
    return await createImageBitmap(new Blob([blob], { type: mimeOf(from) }));
  } catch (err) {
    if (from === 'ico') return decodeIco(new Uint8Array(await blob.arrayBuffer()));
    throw new Error(`The ${FORMATS[from].label} could not be read. The file may be damaged.`);
  }
}

// ------------------------------------------------------------------ draw

function canvasFor(bitmap, maxSide, background) {
  let { width: w, height: h } = bitmap;
  const limit = +maxSide || 0;
  if (limit && Math.max(w, h) > limit) {
    const k = limit / Math.max(w, h);
    w = Math.max(1, Math.round(w * k));
    h = Math.max(1, Math.round(h * k));
  }
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d');
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  return c;
}

const pixels = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height);
const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

// ------------------------------------------------------------------ encode

function writeBmp(img) {
  const { width: w, height: h, data } = img;
  const row = (w * 3 + 3) & ~3;
  const out = new Uint8Array(54 + row * h);
  const dv = new DataView(out.buffer);
  out[0] = 0x42; out[1] = 0x4d;
  dv.setUint32(2, out.length, true);
  dv.setUint32(10, 54, true);
  dv.setUint32(14, 40, true);
  dv.setInt32(18, w, true);
  dv.setInt32(22, h, true);
  dv.setUint16(26, 1, true);
  dv.setUint16(28, 24, true);
  dv.setUint32(34, row * h, true);
  dv.setInt32(38, 2835, true);
  dv.setInt32(42, 2835, true);
  for (let y = 0; y < h; y++) {
    const dst = 54 + (h - 1 - y) * row;
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4;
      out[dst + x * 3] = data[s + 2];
      out[dst + x * 3 + 1] = data[s + 1];
      out[dst + x * 3 + 2] = data[s];
    }
  }
  return out;
}

async function writeIco(bitmap) {
  const side = Math.max(bitmap.width, bitmap.height);
  const sizes = [16, 24, 32, 48, 64, 128, 256].filter((s) => s <= Math.max(16, side));
  const pngs = [];
  for (const s of sizes) {
    const c = new OffscreenCanvas(s, s);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    const k = s / side;
    const w = bitmap.width * k, h = bitmap.height * k;
    ctx.drawImage(bitmap, (s - w) / 2, (s - h) / 2, w, h);
    pngs.push(await bytesOf(await c.convertToBlob({ type: 'image/png' })));
  }
  const head = 6 + 16 * sizes.length;
  const out = new Uint8Array(head + pngs.reduce((n, p) => n + p.length, 0));
  const dv = new DataView(out.buffer);
  dv.setUint16(2, 1, true);
  dv.setUint16(4, sizes.length, true);
  let off = head;
  sizes.forEach((s, i) => {
    const e = 6 + i * 16;
    out[e] = s === 256 ? 0 : s;
    out[e + 1] = s === 256 ? 0 : s;
    dv.setUint16(e + 4, 1, true);
    dv.setUint16(e + 6, 32, true);
    dv.setUint32(e + 8, pngs[i].length, true);
    dv.setUint32(e + 12, off, true);
    out.set(pngs[i], off);
    off += pngs[i].length;
  });
  return out;
}

async function writeGif(img) {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc');
  const palette = quantize(img.data, 256, { format: 'rgba4444', oneBitAlpha: true });
  const index = applyPalette(img.data, palette, 'rgba4444');
  const transparent = palette.findIndex((p) => p[3] === 0);
  const gif = GIFEncoder();
  gif.writeFrame(index, img.width, img.height, { palette, transparent: transparent >= 0, transparentIndex: Math.max(0, transparent) });
  gif.finish();
  return gif.bytes();
}

async function writeWebp(c, quality) {
  const blob = await c.convertToBlob({ type: 'image/webp', quality: quality / 100 });
  if (blob.type === 'image/webp') return bytesOf(blob);
  const { encode } = await import('@jsquash/webp');
  return new Uint8Array(await encode(pixels(c), { quality }));
}

async function writeAvif(c, quality) {
  const { encode } = await import('@jsquash/avif');
  return new Uint8Array(await encode(pixels(c), { quality, speed: 7 }));
}

async function writeTiff(img) {
  const UTIF = (await import('utif2')).default;
  return new Uint8Array(UTIF.encodeImage(img.data.buffer, img.width, img.height));
}

const PAGE = { a4: [595.28, 841.89], letter: [612, 792] };

/** Pictures (and PDFs) become pages of one PDF. Each item is { blob, format }. */
export async function toPdf(items, opts = {}, progress = () => {}) {
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  let i = 0;
  for (const it of items) {
    progress(i++ / items.length);
    if (it.format === 'pdf') {
      const src = await PDFDocument.load(await it.blob.arrayBuffer(), { ignoreEncryption: true });
      for (const p of await doc.copyPages(src, src.getPageIndices())) doc.addPage(p);
      continue;
    }
    let img;
    if (it.format === 'jpg') img = await doc.embedJpg(await it.blob.arrayBuffer()); // no re-encoding: same quality, same size
    else if (it.format === 'png') img = await doc.embedPng(await it.blob.arrayBuffer());
    else {
      const bmp = await decode(it.blob, it.format);
      const c = canvasFor(bmp, opts.maxSide, null);
      // photos go in as high-quality JPEG (small); anything with see-through parts stays PNG
      const px = pixels(c).data;
      let clear = false;
      for (let i = 3; i < px.length; i += 16) if (px[i] < 255) { clear = true; break; }
      img = clear
        ? await doc.embedPng(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())
        : await doc.embedJpg(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer());
    }
    const size = PAGE[opts.page];
    if (size) {
      const [pw, ph] = img.width > img.height && opts.page ? [size[1], size[0]] : size;
      const m = 36, k = Math.min((pw - 2 * m) / img.width, (ph - 2 * m) / img.height, 1);
      const w = img.width * k, h = img.height * k;
      doc.addPage([pw, ph]).drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
    } else {
      const w = img.width * 0.75, h = img.height * 0.75; // 96 px per inch → points
      doc.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
    }
  }
  progress(1);
  return doc.save();
}

// ------------------------------------------------------------------ warming up

export function prepare(from, to) {
  if (from === 'heic') import('heic-to/next');
  if (from === 'tiff' || to === 'tiff') import('utif2');
  if (to === 'avif') import('@jsquash/avif');
  if (to === 'gif') import('gifenc');
  if (to === 'pdf') import('pdf-lib');
}

// ------------------------------------------------------------------ entry

export async function convert({ blob, from, to, options: o = {}, progress }) {
  if (to === 'pdf') return { bytes: await toPdf([{ blob, format: from }], o, progress) };

  const bmp = await decode(blob, from);
  progress(0.4);
  const flat = to === 'jpg' || to === 'bmp' ? o.background || '#ffffff' : null;
  if (to === 'ico') return { bytes: await writeIco(bmp) };
  const c = canvasFor(bmp, o.maxSide, flat);
  bmp.close?.();
  progress(0.6);
  const q = +o.quality || 85;
  let bytes;
  switch (to) {
    case 'jpg': bytes = await bytesOf(await c.convertToBlob({ type: 'image/jpeg', quality: q / 100 })); break;
    case 'png': bytes = await bytesOf(await c.convertToBlob({ type: 'image/png' })); break;
    case 'webp': bytes = await writeWebp(c, q); break;
    case 'avif': bytes = await writeAvif(c, +o.quality || 60); break;
    case 'gif': bytes = await writeGif(pixels(c)); break;
    case 'bmp': bytes = writeBmp(pixels(c)); break;
    case 'tiff': bytes = await writeTiff(pixels(c)); break;
    default: throw new Error(`Recast can't make ${to} from a picture.`);
  }
  return { bytes, notes: [`${c.width} × ${c.height} pixels`] };
}
