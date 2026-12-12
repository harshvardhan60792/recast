// Build-time pages. The converter is one page; this plugin prints a copy of it for every
// conversion in src/pages.js (heic-to-jpg/index.html and so on), each with its own title,
// description and guide, so a search for "heic to jpg" lands on a page made for it.
// It also writes the sitemap, robots.txt, the app manifest and the not-found page.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { FORMATS, READABLE, ext, targetsFor } from '../src/formats.js';
import { PAGES, ABOUT, FAMILY_ORDER, nameOf, notesFor, questionsFor } from '../src/pages.js';

const NAME = 'Recast';
const PLURAL = { image: 'Pictures', video: 'Video', audio: 'Sound', document: 'Documents', sheet: 'Tables', data: 'Data', subtitle: 'Subtitles', archive: 'Archives' };

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// On Cloudflare Pages the build is told its deployment address, such as
// https://3f2a1b.recast.pages.dev; the site's own address is that without the first part.
function cloudflareUrl() {
  try {
    const host = new URL(process.env.CF_PAGES_URL || '').hostname;
    const parts = host.split('.');
    if (!host.endsWith('.pages.dev') || parts.length < 3) return '';
    return `https://${parts.slice(-3).join('.')}/`;
  } catch { return ''; }
}

function siteUrl() {
  // an explicit address wins, then Cloudflare's, then the homepage in package.json
  let u = process.env.SITE_URL || cloudflareUrl();
  if (!u) try { u = JSON.parse(readFileSync(resolve('package.json'), 'utf8')).homepage || ''; } catch {}
  if (!u) return '';
  return u.endsWith('/') ? u : u + '/';
}

const pageBySlug = new Map(PAGES.map((p) => [p.slug, p]));
const link = (p, root) => `<a href="${root}${p.slug}/">${esc(p.fromName)} to ${esc(p.toName)}</a>`;

// ------------------------------------------------------------------ the parts of a page

function head(page, site) {
  const title = page
    ? `${page.fromName} to ${page.toName} converter: free, private, no upload | ${NAME}`
    : `${NAME}: convert files in your browser, free and without uploading`;
  const description = page
    ? `Convert ${page.fromThing} to ${page.toName} in your browser. Free, no sign-up, no watermark, and nothing is uploaded: your files stay on your device.`
    : `Convert pictures, video, sound, documents, tables and data in your browser. Free, no sign-up, and nothing is uploaded: your files stay on your device.`;
  const url = site ? site + (page ? `${page.slug}/` : '') : '';
  const app = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: page ? `${NAME}: ${page.fromName} to ${page.toName}` : NAME,
    description,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires a current web browser',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    ...(url ? { url } : {}),
  };
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    url && `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${NAME}">`,
    `<meta property="og:title" content="${esc(page ? `${page.fromName} to ${page.toName}, on your own device` : `${NAME}: convert files without uploading them`)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    url && `<meta property="og:url" content="${esc(url)}">`,
    site && `<meta property="og:image" content="${esc(site)}og.jpg">`,
    site && `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<script type="application/ld+json">${JSON.stringify(app).replace(/</g, '\\u003c')}</script>`,
  ].filter(Boolean).join('\n');
}

function lede(page) {
  if (!page) return `<h1>Change a file into another format</h1>\n<p>It happens on this device, so nothing is uploaded.</p>`;
  return `<h1>${esc(page.fromName)} to ${esc(page.toName)}</h1>\n<p>Turn ${esc(page.fromThing)} into ${esc(page.toThing)}, here on your device. Nothing is uploaded.</p>`;
}

function spec(id) {
  return `<div class="spec"><p class="spec-code" aria-hidden="true">${esc(ext(id))}</p><h3>About ${esc(nameOf(id))}</h3><p>${esc(ABOUT[id])}</p></div>`;
}

function guide(page, root) {
  if (!page) return home(root);
  const { fromName, toName, fromThing, toThing } = page;
  const steps = [
    `Drop your ${fromThing} on the dial above, or press Choose files.`,
    `Recast converts each one to ${toName} straight away, right here on your device.`,
    `Press Save, or Save all to get every ${toName} in one ZIP file.`,
  ];
  const notes = notesFor(page);
  const sameFrom = PAGES.filter((p) => p !== page && p.from === page.from);
  const sameTo = PAGES.filter((p) => p !== page && p.to === page.to && p.from !== page.from);
  const others = targetsFor(page.from).map((t) => t.to).filter((to) => to !== page.to && !sameFrom.some((p) => p.to === to));
  return `<section class="guide" aria-labelledby="guide-h">
<div class="guide-main">
<h2 id="guide-h">How to convert ${esc(fromName)} to ${esc(toName)}</h2>
<ol class="steps">${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
${notes.length ? `<h2>Good to know</h2>\n<ul class="notes">${notes.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
<h2>Questions</h2>
<dl class="faq">${questionsFor(page).map(([q, a]) => `<div><dt>${esc(q)}</dt><dd>${esc(a)}</dd></div>`).join('')}</dl>
</div>
<aside class="guide-side" aria-label="About these formats">
${spec(page.from)}
${spec(page.to)}
<nav class="more" aria-label="Related conversions">
${sameFrom.length ? `<h3>More from ${esc(fromName)}</h3><ul>${sameFrom.map((p) => `<li>${link(p, root)}</li>`).join('')}</ul>` : ''}
${others.length ? `<p class="more-also">${esc(fromName)} can also become ${others.map((id) => esc(nameOf(id))).join(', ')}. Drop it on the dial to choose.</p>` : ''}
${sameTo.length ? `<h3>Other ways to make ${esc(toName)}</h3><ul>${sameTo.map((p) => `<li>${link(p, root)}</li>`).join('')}</ul>` : ''}
<p class="more-all"><a href="${root}#every">Every conversion</a></p>
</nav>
</aside>
</section>`;
}

function home(root) {
  const groups = FAMILY_ORDER.map((fam) => {
    const list = PAGES.filter((p) => FORMATS[p.from].family === fam);
    return list.length ? `<div class="every-group"><h3>${PLURAL[fam]}</h3><ul>${list.map((p) => `<li>${link(p, root)}</li>`).join('')}</ul></div>` : '';
  }).join('\n');
  return `<section class="guide guide--home" id="every" aria-labelledby="every-h">
<h2 id="every-h">Popular conversions</h2>
<p class="every-lede">Each has its own page, set up to convert in one step. Recast opens ${READABLE.length} formats in all; drop any of them on the dial to see what it can become.</p>
<div class="every">${groups}</div>
</section>`;
}

// ------------------------------------------------------------------ putting a page together

function render(template, page, site) {
  const root = page ? '../' : './';
  let html = template;
  if (page) html = html.replace(/(\s(?:src|href))="\.\//g, '$1="../');
  html = html.replace('<html lang="en">', `<html lang="en" data-root="${root}"${page ? ` data-from="${page.from}" data-to="${page.to}"` : ''}>`);
  html = html.replace(/<!--head:start-->[\s\S]*?<!--head:end-->/, head(page, site));
  html = html.replace(/<!--lede:start-->[\s\S]*?<!--lede:end-->/, lede(page));
  html = html.replace('<!--guide-->', guide(page, root));
  return html;
}

function csp(html) {
  // a preview inside another host's viewer keeps that host's own policy instead
  if (process.env.RECAST_PREVIEW) return html
    .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="claude:search" content="Recast, a file converter that runs in the browser. Drop a picture, video, sound file, document or table on an inked dial and press the format you want. Drawn like a two-ink riso print with dot-matrix lettering.">')
    .replace('</head>', '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@200..800&family=Doto:ROND,wght@0..100,100..900&display=swap">\n</head>')
    .replace('<main id="main">', '<p class="preview-note">Preview of the look and feel. Converting is switched off here and works on the published site.</p>\n<main id="main">');
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval' blob: ${hashes.join(' ')}`,
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    "connect-src 'self' data: blob:",
    "frame-src 'self' blob: data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ');
  return html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${policy}">`);
}

function manifest() {
  // "Open with Recast" on the desktop, and Recast in the phone's share sheet
  const accept = {};
  for (const id of READABLE) {
    const exts = FORMATS[id].ext.filter((e) => !e.includes('.')).map((e) => '.' + e);
    if (id === 'tgz') exts.push('.gz');
    (accept[FORMATS[id].mime] ||= []).push(...exts);
  }
  return JSON.stringify({
    name: NAME,
    short_name: NAME,
    description: 'Change a file into another format, on your own device.',
    id: './',
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: '#e3e6df',
    theme_color: '#e3e6df',
    icons: [
      { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    file_handlers: [{ action: './', accept }],
    launch_handler: { client_mode: 'focus-existing' },
    share_target: {
      action: './share',
      method: 'POST',
      enctype: 'multipart/form-data',
      params: { files: [{ name: 'files', accept: ['*/*', ...Object.keys(accept)] }] },
    },
  }, null, 2);
}

function notFound(site) {
  const home = site || './';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found | ${NAME}</title><meta name="robots" content="noindex">
<style>body{margin:0;min-height:100svh;display:grid;place-items:center;background:#e3e6df;color:#1d2126;font:18px/1.5 system-ui,sans-serif;text-align:center;padding:24px}
@media (prefers-color-scheme:dark){body{background:#161a21;color:#e3e6df}a{color:#8a9bff}}a{color:#2b44d4;font-weight:600}h1{font-size:28px;margin:0 0 8px}
.n{position:relative;font:900 clamp(96px,26vw,220px)/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:-.04em;margin-bottom:12px}
.n span{display:block;color:#2b44d4;mix-blend-mode:multiply}.n span+span{position:absolute;inset:0;color:#ff4d8d;animation:j 2.4s steps(1) infinite}
@media (prefers-color-scheme:dark){.n span{mix-blend-mode:screen}}
@keyframes j{0%{transform:translate(4px,3px)}8%{transform:translate(-7px,1px)}10%{transform:translate(9px,-2px)}12%,70%{transform:translate(4px,3px)}72%{transform:translate(2px,-6px)}74%{transform:translate(4px,3px)}}
@media (prefers-reduced-motion:reduce){.n span+span{animation:none}}</style></head>
<body><main><div class="n" aria-hidden="true"><span>404</span><span>404</span></div><h1>There’s no page here</h1><p>The converter is still where it was.</p><p><a href="${esc(home)}">Open Recast</a></p></main></body></html>
`;
}

// ------------------------------------------------------------------ the plugin

export function site() {
  let template = '';
  let outDir = 'dist';
  const pageFor = (path) => {
    const m = (path || '').match(/^\/([a-z0-9-]+)\/?(?:index\.html)?(?:[?#].*)?$/);
    return m ? pageBySlug.get(m[1]) || null : null;
  };
  return [
    {
      // while developing: serve /heic-to-jpg/ and friends from index.html
      name: 'recast-pages-dev',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          const page = pageFor(req.url);
          if (!page) return next();
          if (!/\/(index\.html)?(\?.*)?$/.test(req.url)) { res.statusCode = 301; res.setHeader('Location', `/${page.slug}/`); return res.end(); }
          const raw = readFileSync(resolve('index.html'), 'utf8');
          const html = await server.transformIndexHtml(req.url, raw);
          res.setHeader('Content-Type', 'text/html');
          res.end(html);
        });
      },
      transformIndexHtml: {
        order: 'pre',
        handler: (html, ctx) => render(html, pageFor(ctx.path), ''),
      },
    },
    {
      name: 'recast-pages-build',
      apply: 'build',
      configResolved(config) { outDir = config.build.outDir; },
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          template = csp(html);
          return render(template, null, siteUrl());
        },
      },
      writeBundle() {
        const site = siteUrl();
        for (const page of PAGES) {
          const dir = join(outDir, page.slug);
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, 'index.html'), render(template, page, site));
        }
        writeFileSync(join(outDir, 'manifest.webmanifest'), manifest());
        writeFileSync(join(outDir, '404.html'), notFound(site));
        const day = new Date().toISOString().slice(0, 10);
        if (site) {
          const urls = ['', ...PAGES.map((p) => `${p.slug}/`)];
          writeFileSync(join(outDir, 'sitemap.xml'),
            `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(site + u)}</loc><lastmod>${day}</lastmod></url>`).join('\n')}\n</urlset>\n`);
          writeFileSync(join(outDir, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${site}sitemap.xml\n`);
        } else {
          writeFileSync(join(outDir, 'robots.txt'), 'User-agent: *\nAllow: /\n');
          this.warn('SITE_URL is not set, so the pages have no canonical address and there is no sitemap. Set "homepage" in package.json or the SITE_URL variable.');
        }
        console.log(`  ${PAGES.length} conversion pages written`);
      },
    },
  ];
}
