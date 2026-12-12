# Recast

**[Open Recast](https://harshvardhan60792.github.io/recast/)**

Recast changes a file into another format, right in your browser. Drop a picture, a video, a song, a document or a spreadsheet on the dial and press the format you want. Your file never leaves your computer: there is no server, nothing is uploaded, and after the first visit it works offline.

![The Recast dial with a HEIC photo loaded and its formats around the edge](docs/screenshot.jpg)

## What it converts

| Kind | Opens | Saves as |
| --- | --- | --- |
| Pictures | JPG, PNG, WebP, AVIF, HEIC, GIF, BMP, TIFF, ICO, SVG | JPG, PNG, WebP, AVIF, GIF, TIFF, BMP, ICO, PDF |
| Video | MP4, MOV, WebM, MKV, animated GIF | MP4, WebM, MOV, MKV, GIF, and the sound alone as MP3, M4A, WAV or OGG |
| Sound | MP3, WAV, M4A, AAC, OGG/Opus, FLAC | MP3, WAV, M4A, OGG, FLAC |
| Documents | Markdown, Word (DOCX), HTML, plain text | PDF, Word, HTML, Markdown, plain text |
| PDF | PDF | PNG or JPG (one per page), plain text |
| Tables | Excel (XLSX), CSV, TSV | Excel, CSV, TSV, JSON, PDF, HTML, Markdown |
| Data | JSON, YAML, TOML, XML | each other; JSON lists also to CSV and Excel |
| Subtitles | SRT, WebVTT | each other, or the spoken lines as text |
| Archives | Zip, tar, tar.gz | each other |

With several files open you can convert them all to one format, or put pictures and PDFs together into a single PDF.

### A page for each conversion

Besides the home page, the build makes about 100 pages such as `/heic-to-jpg/`, `/word-to-pdf/` and `/mp4-to-mp3/`. Each is the same converter, set to that conversion: drop a file and it converts straight away, with nothing else to press. Underneath is a short guide for that pair: the steps, what to expect (quality, transparency, what is and isn't carried over), the common questions, and links to related conversions. The list lives in [`src/pages.js`](src/pages.js); add a line there to add a page.

These pages are what people find in a search engine, so the build also writes a `sitemap.xml`, `robots.txt`, canonical addresses and link previews for them.

### Like an app

Recast can be installed from the browser's menu. Once installed it opens files from the computer's **Open with** menu, appears in the phone's **Share** menu (share a photo to Recast to convert it), and works with no connection.

## Why it's quick

- **Nothing runs until you press a format.** When a file lands, Recast reads just enough of it to recognise it. Pointing at a format starts loading the code it needs, so by the time you click, it's ready.
- **Copy, don't re-encode.** If the video and sound in a file already fit the new container (MOV to MP4, MKV to WebM), they're copied across untouched. That takes moments and loses nothing.
- **Your hardware does the heavy lifting.** Video and sound go through the browser's own encoders (WebCodecs), which use the graphics chip where there is one. There's no 30 MB copy of ffmpeg to download.
- **The page stays smooth.** Pictures, video, archives and data each convert in their own background worker, so a long video never holds up a photo.
- **Only what you use is downloaded.** The first visit loads about 12 KB of script; each converter arrives the first time it's needed and is cached for next time.

## Privacy

Recast is a static site. It makes no requests to any other site: the fonts are bundled, there are no analytics, and a strict Content Security Policy blocks connections to anywhere but its own address. You can confirm this in your browser's network panel, or by turning off your connection after the page loads.

## Running it yourself

You need Node.js 20 or newer.

```bash
npm install
```

```bash
npm run dev
```

That serves the site at http://localhost:5173 with live reload. To make the production build in `dist/`:

```bash
npm run build
```

The build is plain static files and can be hosted anywhere. Set `SITE_URL` (or `homepage` in `package.json`) to the address the site will live at, so the sitemap and canonical links point there:

```bash
SITE_URL=https://example.pages.dev npm run build
```

### Tests

`npm test` builds nothing itself; run `npm run build` first. It then drives the built site in headless Chromium, converts real files through the interface (about 90 conversions, each output fed back in as an input), checks every conversion page, the one-step drop, sharing from another app and offline use, and reports what passed.

```bash
npm run build && npm test
```

It uses Playwright; install it with `npm i -D playwright && npx playwright install chromium` if you don't have it.

## Publishing for free

### GitHub Pages

The site lives at `https://<your-user>.github.io/<repository>/`. A workflow (`.github/workflows/deploy.yml`) builds and publishes it on every push to `main`, and fills in the site's address by itself.

1. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Push to `main`, or run the workflow from the **Actions** tab.

GitHub Pages has a soft limit of 100 GB of traffic a month and ignores `public/_headers`, so AVIF encoding runs on one thread.

### Cloudflare Pages

No bandwidth limit, an address like `https://<name>.pages.dev`, and it sends the headers in [`public/_headers`](public/_headers), which turn on multi-threaded AVIF encoding and tighter security.

1. Make a free Cloudflare account and open **Workers & Pages → Create → Pages → Connect to Git**.
2. Choose this repository. Framework preset: **None**. Build command: `npm run build`. Build output directory: `dist`.
3. Save and deploy. The build reads its address from Cloudflare, so no settings are needed.

Search engines tie a page's ranking to its address, so pick one host and stay with it if you can.

### Anywhere else

`npm run build` makes plain static files in `dist/` that any host can serve. Set `SITE_URL` to the site's address when you build.

### After it's live

Add the site to [Google Search Console](https://search.google.com/search-console) and [Bing Webmaster Tools](https://www.bing.com/webmasters) (both free), and submit `sitemap.xml`. They show which searches the pages appear for, without adding any tracking to the site.

## How it's built

There's no framework: the interface is plain JavaScript and CSS, bundled with Vite.

```
src/
  main.js        the dial, files, results and saving
  formats.js     what Recast reads and writes, and how it recognises a file
  pages.js       the conversion pages and the text on them
  options.js     the settings under "Adjust"
  run.js         sends each job to the right converter
  worker.js      background worker host
  engines/
    image.js     pictures (browser decoders, plus HEIC, TIFF, AVIF, GIF, ICO, BMP writers)
    media.js     video and sound (Mediabunny over WebCodecs)
    doc.js       documents, through clean HTML (marked, mammoth, turndown, docx, pdfmake)
    pdf.js       PDF pages and text (PDF.js)
    sheet.js     spreadsheets (read-excel-file, write-excel-file, Papa Parse)
    data.js      JSON, YAML, TOML, XML
    subs.js      SRT and WebVTT
    archive.js   zip, tar, tar.gz (fflate)
scripts/
  site.mjs       build step: conversion pages, sitemap, manifest, security policy
  test.mjs       the end-to-end test
public/
  sw.js          offline support and the share-sheet receiver
```

Each converter is a module with one `convert()` function, so adding a format usually means adding a line to `formats.js` and a case to one engine.

## Credits

Recast stands on a lot of open-source work. Thanks in particular to [Mediabunny](https://mediabunny.dev), [PDF.js](https://mozilla.github.io/pdf.js/), [pdfmake](https://pdfmake.github.io/), [pdf-lib](https://pdf-lib.js.org), [mammoth](https://github.com/mwilliamson/mammoth.js), [docx](https://docx.js.org), [marked](https://marked.js.org), [Turndown](https://github.com/mixmark-io/turndown), [fflate](https://github.com/101arrowz/fflate), [jSquash](https://github.com/jamsinclair/jSquash), [heic-to](https://github.com/hoppergee/heic-to) (libheif) and [UTIF](https://github.com/photopea/UTIF.js). The typefaces are [Doto](https://github.com/oliverlalan/Doto) and [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/).

The full licence text of every bundled package is in [`THIRD_PARTY_NOTICES.txt`](THIRD_PARTY_NOTICES.txt), which the build also publishes next to the site.

## Licence

MIT. See [LICENSE](LICENSE).
