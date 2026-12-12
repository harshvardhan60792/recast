// One of these runs per engine (pictures, media, archives, data, subtitles), so a long
// video encode never holds up a picture. Engines stay loaded between jobs.
import { FORMATS } from './formats.js';

const LOAD = {
  image: () => import('./engines/image.js'),
  media: () => import('./engines/media.js'),
  archive: () => import('./engines/archive.js'),
  data: () => import('./engines/data.js'),
  subs: () => import('./engines/subs.js'),
};
const mods = {};
const load = (e) => (mods[e] ||= LOAD[e]());

self.onmessage = async ({ data: m }) => {
  if (m.type === 'warm') return void load(m.engine).then((mod) => mod.prepare?.(m.from, m.to)).catch(() => {});
  if (m.type === 'cancel') return void (await load(m.engine)).cancel?.();
  if (m.type !== 'job') return;
  const progress = (p) => self.postMessage({ type: 'progress', id: m.id, p });
  try {
    const mod = await load(m.engine);
    const r = m.combine
      ? { bytes: await mod.toPdf(m.items, m.options, progress) }
      : await mod.convert({ ...m.job, progress });
    const type = FORMATS[m.job?.to || 'pdf']?.mime || 'application/octet-stream';
    const files = r.files || [{ blob: new Blob([r.bytes], { type }) }];
    self.postMessage({ type: 'done', id: m.id, files, notes: r.notes || [] });
  } catch (e) {
    self.postMessage({ type: 'error', id: m.id, message: String(e?.message || e) });
  }
};
