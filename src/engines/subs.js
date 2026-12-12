// SRT ⇄ WebVTT, and either to plain text (the spoken lines only).
const TIME = /(\d{1,2}):(\d\d):(\d\d)[,.](\d{1,3})|(\d\d):(\d\d)[,.](\d{1,3})/;

function seconds(s) {
  const m = s.match(TIME);
  if (!m) return null;
  if (m[1] !== undefined) return +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, '0') / 1000;
  return +m[5] * 60 + +m[6] + +m[7].padEnd(3, '0') / 1000;
}

function stamp(t, sep) {
  const ms = Math.round(t * 1000);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${sep}${p(ms % 1000, 3)}`;
}

function cues(src) {
  const out = [];
  for (const block of src.replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = block.split('\n');
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const [a, rest] = lines[i].split('-->');
    const start = seconds(a), end = seconds(rest);
    if (start == null || end == null) continue;
    out.push({ start, end, text: lines.slice(i + 1).join('\n').trim() });
  }
  return out;
}

export async function convert({ blob, to }) {
  const list = cues(await blob.text());
  if (!list.length) throw new Error('No subtitle timings were found in this file.');
  let out;
  if (to === 'vtt') out = 'WEBVTT\n\n' + list.map((c) => `${stamp(c.start, '.')} --> ${stamp(c.end, '.')}\n${c.text}`).join('\n\n') + '\n';
  else if (to === 'srt') out = list.map((c, i) => `${i + 1}\n${stamp(c.start, ',')} --> ${stamp(c.end, ',')}\n${c.text.replace(/<\/?[^>]+>/g, '')}`).join('\n\n') + '\n';
  else out = list.map((c) => c.text.replace(/<\/?[^>]+>/g, '')).join('\n') + '\n';
  return { bytes: new TextEncoder().encode(out), notes: [`${list.length} lines of dialogue`] };
}
