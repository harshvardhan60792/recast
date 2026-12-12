import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { site } from './scripts/site.mjs';

// The pages, sitemap, manifest and strict Content-Security-Policy come from scripts/site.mjs.
// The policy allows no third-party hosts at all; the one inline script is allowed by its hash.
// RECAST_PREVIEW=1 builds a look-and-feel preview with no converters and fonts from
// Google Fonts, for hosts that only allow first-party code (see src/run-preview.js).
const preview = !!process.env.RECAST_PREVIEW;
const empty = fileURLToPath(new URL('./src/empty.css', import.meta.url));

export default defineConfig({
  base: './',
  plugins: [site()],
  resolve: preview ? {
    alias: [
      { find: /^\.\/run\.js$/, replacement: fileURLToPath(new URL('./src/run-preview.js', import.meta.url)) },
      { find: /^@fontsource-variable\/.*$/, replacement: empty },
    ],
  } : {},
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@jsquash/avif', '@jsquash/webp', 'heic-to'] },
  preview: {
    // the same headers the live site sends (public/_headers), so tests see what visitors see
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'X-Content-Type-Options': 'nosniff',
    },
  },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 4000,
    sourcemap: false,
  },
});
