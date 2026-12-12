// End-to-end check: drives the built site in headless Chromium, converting real files
// through the real interface, and feeding outputs back in as inputs.
//   npm run build && npm test
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node-tools/node_modules/playwright-core')); }
const { zipSync, gzipSync } = require('fflate');

const root = new URL('..', import.meta.url).pathname;
const out = join(root, 'test-output');
mkdirSync(out, { recursive: true });
const PORT = 4179;
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { cwd: root, stdio: 'ignore', detached: true });
const stop = () => { try { process.kill(-server.pid); } catch {} };
process.on('exit', stop);
process.on('uncaughtException', (e) => { console.error(e); stop(); process.exit(2); });
await new Promise((r) => setTimeout(r, 1500));

// ---------------------------------------------------------------- fixtures made here
function wav(seconds = 2, rate = 44100) {
  const n = seconds * rate, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 440) * 12000), 44 + i * 2);
  return b;
}
const te = (s) => Buffer.from(s);
const fixtures = {
  'tone.wav': wav(),
  'config.json': te(JSON.stringify({ name: 'recast', version: 1, tags: ['a', 'b'], owner: { team: 'tools', active: true } }, null, 2)),
  'list.json': te(JSON.stringify([{ id: 1, city: 'Oslo', temp: { min: -3, max: 4 } }, { id: 2, city: 'Lima', temp: { min: 15, max: 22 } }])),
  'site.yaml': te('title: Notes\nitems:\n  - one\n  - two\nnested:\n  deep: true\n'),
  'app.toml': te('title = "App"\n[server]\nport = 8080\nhosts = ["a", "b"]\n'),
  'feed.xml': te('<?xml version="1.0"?>\n<feed><entry id="1"><title>Hello</title></entry><entry id="2"><title>World</title></entry></feed>\n'),
  'talk.srt': te('1\n00:00:01,000 --> 00:00:03,500\nHello there.\n\n2\n00:00:04,000 --> 00:00:06,000\nGeneral <i>Kenobi</i>.\n'),
  'page.html': te('<!doctype html><html><head><title>Page</title><script>alert(1)</script></head><body><h1>Title</h1><p>Some <b>bold</b> and <a href="https://example.com">a link</a>.</p><ul><li>One</li><li>Two<ul><li>Two point one</li></ul></li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table></body></html>'),
  'notes.txt': te('First paragraph line one.\nLine two.\n\nSecond paragraph.\n'),
  'bundle.zip': Buffer.from(zipSync({ 'readme.txt': te('hello'), 'docs/guide.md': te('# Guide'), 'docs/': new Uint8Array(0) })),
};
for (const [n, b] of Object.entries(fixtures)) writeFileSync(join(out, n), b);
for (const n of ['field-notes.md', 'planets.csv', 'orbit.svg']) writeFileSync(join(out, n), readFileSync(join(root, 'public/samples', n)));
// made with libheif and ffmpeg: a HEIC photo, H.264/AAC in MP4 and MOV, VP9/Opus in WebM
for (const n of ['photo.heic', 'clip.mp4', 'clip.mov', 'talk.webm']) writeFileSync(join(out, n), readFileSync(join(root, 'test/fixtures', n)));

// ---------------------------------------------------------------- driving the page
const browser = await chromium.launch();
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

const results = [];
async function run(file, to, expect = 'done') {
  const started = Date.now();
  await page.goto(`http://localhost:${PORT}/`);
  try { await page.setInputFiles('#picker', join(out, file)); } catch { results.push({ file, to, ok: false, why: 'input file missing (an earlier step failed)' }); return null; }
  const target = page.locator(`.target[data-to="${to}"]`);
  try {
    await target.waitFor({ timeout: 5000 });
  } catch {
    const core = await page.locator('#core').innerText();
    results.push({ file, to, ok: false, why: `no target (${core.replace(/\s+/g, ' ')})` });
    return null;
  }
  await target.click();
  const ticket = page.locator('.ticket').first();
  await page.waitForFunction(() => { const t = document.querySelector('.ticket'); return t && (t.dataset.state === 'done' || t.dataset.state === 'error'); }, null, { timeout: 120000 }).catch(() => {});
  const state = await ticket.getAttribute('data-state');
  const ms = Date.now() - started;
  if (state !== 'done') {
    const why = (await ticket.innerText()).replace(/\s+/g, ' ').slice(0, 200);
    results.push({ file, to, ok: expect !== 'done', state, ms, why });
    return null;
  }
  const [dl] = await Promise.all([page.waitForEvent('download'), ticket.locator('.btn--ink').click()]);
  const name = dl.suggestedFilename();
  const path = join(out, name);
  await dl.saveAs(path);
  const bytes = readFileSync(path);
  const meta = (await ticket.locator('.ticket-meta').innerText()).trim();
  results.push({ file, to, ok: expect !== 'error', ms, name, size: bytes.length, meta });
  return name;
}

const chain = async (file, tos, back) => {
  for (const to of tos) {
    const made = await run(file, to);
    if (made && back) await run(made, back);
  }
};

await chain('orbit.svg', ['png']);
await chain('orbit.png', ['jpg', 'webp', 'avif', 'gif', 'bmp', 'tiff', 'ico', 'pdf'], 'png');
await chain('field-notes.md', ['pdf', 'docx', 'html', 'txt']);
await chain('field-notes.docx', ['md', 'html', 'pdf', 'txt']);
await chain('page.html', ['md', 'docx', 'txt', 'pdf']);
await chain('notes.txt', ['docx', 'html', 'md']);
await chain('field-notes.pdf', ['png', 'jpg', 'txt']);
await chain('planets.csv', ['xlsx', 'json', 'pdf', 'html', 'md', 'tsv']);
await chain('planets.xlsx', ['csv', 'json']);
await chain('config.json', ['yaml', 'toml', 'xml']);
await chain('list.json', ['csv', 'xlsx']);
await chain('site.yaml', ['json', 'toml']);
await chain('app.toml', ['json', 'yaml']);
await chain('feed.xml', ['json', 'yaml']);
await chain('talk.srt', ['vtt', 'txt']);
await chain('talk.vtt', ['srt']);
await chain('bundle.zip', ['tgz', 'tar']);
await chain('bundle.tar.gz', ['zip']);
await chain('bundle.tar', ['zip']);
await chain('tone.wav', ['mp3', 'ogg', 'flac', 'm4a']);
await chain('tone.mp3', ['wav']);
await chain('tone.ogg', ['mp3']);
await chain('orbit.gif', ['webm']);
await chain('orbit.webm', ['mkv', 'gif']);
await run('orbit.webm', 'wav', 'error'); // a GIF-made video has no sound: must say so
await run('orbit.webm', 'mp4', 'either'); // open-source Chromium has no H.264 encoder
await chain('photo.heic', ['jpg', 'png', 'pdf']);
await chain('talk.webm', ['mp3', 'wav', 'ogg', 'm4a', 'gif', 'mkv']);
await run('talk.webm', 'mp4', 'either');
await run('clip.mov', 'mp4', 'either'); // a straight copy when the browser can read H.264
await run('clip.mp4', 'webm', 'either');
await run('clip.mp4', 'mp3', 'either');

// several files at once: combine into one PDF, and convert every file
await page.goto(`http://localhost:${PORT}/`);
await page.setInputFiles('#picker', ['orbit.png', 'photo.jpg', 'field-notes.pdf'].map((n) => join(out, n)));
await page.getByRole('button', { name: 'Combine into one PDF' }).click();
await page.waitForFunction(() => document.querySelector('.ticket')?.dataset.state === 'done', null, { timeout: 60000 }).catch(() => {});
const combined = await page.locator('.ticket').first().innerText();
results.push({ file: '3 files', to: 'one pdf', ok: /combined\.pdf/.test(combined), meta: combined.replace(/\s+/g, ' ').slice(0, 120) });
await page.setInputFiles('#picker', []);
await page.goto(`http://localhost:${PORT}/`);
await page.setInputFiles('#picker', ['orbit.png', 'photo.jpg'].map((n) => join(out, n)));
await page.locator('#batch select').selectOption('webp');
await page.getByRole('button', { name: /Convert all 2/ }).click();
await page.waitForFunction(() => [...document.querySelectorAll('.ticket')].filter((t) => t.dataset.state === 'done').length === 2, null, { timeout: 60000 }).catch(() => {});
const n = await page.locator('.ticket[data-state="done"]').count();
results.push({ file: '2 files', to: 'webp each', ok: n === 2, meta: `${n} done` });
await page.screenshot({ path: join(out, 'screen-batch.png'), fullPage: true });

// ---------------------------------------------------------------- conversion pages, sharing, offline
const B = `http://localhost:${PORT}`;
const check = (file, to, ok, meta) => results.push({ file, to, ok: !!ok, meta });
const waitDone = (n = 1) => page.waitForFunction((n) => [...document.querySelectorAll('.ticket')].filter((t) => t.dataset.state === 'done' || t.dataset.state === 'error').length >= n, n, { timeout: 60000 }).catch(() => {});

// every page exists and is set to its pair
const { PAGES } = await import('../src/pages.js');
let missing = [];
for (const p of PAGES) {
  const r = await page.request.get(`${B}/${p.slug}/`);
  const html = await r.text();
  if (!r.ok() || !html.includes(`data-from="${p.from}" data-to="${p.to}"`) || !html.includes(`<h1>${p.fromName} to ${p.toName}</h1>`)) missing.push(p.slug);
}
check(`${PAGES.length} pages`, 'served', !missing.length, missing.length ? `broken: ${missing.join(', ')}` : 'all set to their pair');

// one step: on /heic-to-jpg/ a dropped photo becomes a JPG with nothing else to press
await page.goto(`${B}/heic-to-jpg/`);
check('/heic-to-jpg/', 'heading', (await page.locator('h1').innerText()) === 'HEIC to JPG', await page.title());
check('/heic-to-jpg/', 'goal mark', (await page.locator('.target--goal').innerText()).trim() === 'jpg');
await page.setInputFiles('#picker', join(out, 'photo.heic'));
await waitDone();
const auto = await page.locator('.ticket').first().innerText();
check('/heic-to-jpg/', 'converts on drop', /photo\.jpg/.test(auto) && (await page.locator('.ticket').first().getAttribute('data-state')) === 'done', auto.replace(/\s+/g, ' ').slice(0, 90));
await page.screenshot({ path: join(out, 'screen-page.png'), fullPage: true });

// a file that can't become the page's format is opened normally, with a word about it
await page.goto(`${B}/word-to-pdf/`);
await page.setInputFiles('#picker', ['notes.txt', 'tone.wav'].map((n) => join(out, n)));
await waitDone();
const toastText = await page.locator('#toast').innerText();
check('/word-to-pdf/', 'mixed files', /can’t become PDF/.test(toastText) && (await page.locator('.ticket[data-state="done"]').count()) === 1, toastText);

// files shared from another app arrive through the service worker
await page.goto(`${B}/`);
await page.evaluate(() => navigator.serviceWorker.ready);
if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload();
const landed = await page.evaluate(async () => {
  const fd = new FormData();
  fd.append('files', new File(['# Shared\n\nHello from another app.\n'], 'shared.md', { type: 'text/markdown' }));
  return (await fetch('./share', { method: 'POST', body: fd })).url;
});
await page.goto(landed);
await page.locator('.file-name').waitFor({ timeout: 5000 }).catch(() => {});
check('share sheet', 'opens file', (await page.locator('.file-name').innerText().catch(() => '')) === 'shared.md', landed.replace(B, ''));

// the page is cross-origin isolated (multi-threaded AVIF), and previews still draw under it
check('headers', 'isolated', await page.evaluate(() => crossOriginIsolated));
await page.goto(`${B}/markdown-to-html/`);
await page.setInputFiles('#picker', join(out, 'field-notes.md'));
await waitDone();
const framed = await page.frameLocator('.preview iframe').locator('h1').count().catch(() => 0);
check('html preview', 'draws', framed > 0);

// offline: a conversion page still opens and converts
await page.goto(`${B}/csv-to-json/`);
await ctx.setOffline(true);
await page.reload();
const offH1 = await page.locator('h1').innerText().catch(() => '');
await page.setInputFiles('#picker', join(out, 'planets.csv'));
await waitDone();
check('offline', '/csv-to-json/', offH1 === 'CSV to JSON' && (await page.locator('.ticket').first().getAttribute('data-state')) === 'done', offH1);
await ctx.setOffline(false);

const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await phone.goto(`${B}/heic-to-jpg/`);
await phone.waitForTimeout(400);
await phone.screenshot({ path: join(out, 'screen-page-phone.png') });
await phone.goto(`${B}/`);
await phone.waitForTimeout(400);
await phone.screenshot({ path: join(out, 'screen-home-phone.png'), fullPage: true });

await browser.close();
stop();

let bad = 0;
for (const r of results) {
  if (!r.ok) bad++;
  console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.file} → ${r.to}${r.ms ? ` ${r.ms}ms` : ''}${r.size ? ` ${r.size}B` : ''}${r.meta ? ` (${r.meta})` : ''}${r.why ? ` :: ${r.why}` : ''}`);
}
console.log(`\n${results.length - bad}/${results.length} passed`);
if (errors.length) console.log('page errors:\n' + [...new Set(errors)].slice(0, 20).join('\n'));
process.exit(bad ? 1 : 0);
