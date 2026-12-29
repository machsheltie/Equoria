import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { visualizer } from 'rollup-plugin-visualizer';

/**
 * Subresource Integrity plugin — injects `integrity="sha384-..."` on every
 * <script src="/assets/*"> and <link rel="stylesheet|modulepreload" href="/assets/*">
 * emitted into dist/index.html.
 *
 * Fixes ZAP passive-scan rule 90003 ("Sub Resource Integrity Attribute Missing",
 * issues #68-#71). Runs at `writeBundle` time so the hashes match the final
 * bytes on disk. Font preloads are intentionally skipped — SRI on fonts
 * provides no meaningful protection (they are opaque to JS) and is not flagged.
 */
function subresourceIntegrityPlugin(): Plugin {
  return {
    name: 'equoria-sri',
    apply: 'build',
    enforce: 'post',
    writeBundle(options, bundle) {
      const outDir = options.dir ?? 'dist';
      const htmlPath = path.join(outDir, 'index.html');
      let html: string;
      try {
        html = readFileSync(htmlPath, 'utf-8');
      } catch {
        return; // no index.html produced (library mode etc.)
      }

      const hashFor = (fileName: string): string | null => {
        const entry = bundle[fileName];
        if (!entry) return null;
        const source = entry.type === 'chunk' ? entry.code : entry.source;
        const buf =
          typeof source === 'string'
            ? Buffer.from(source, 'utf-8')
            : Buffer.from(source as Uint8Array);
        return `sha384-${createHash('sha384').update(buf).digest('base64')}`;
      };

      const patched = html.replace(/<(script|link)\b[^>]*>/g, (tag) => {
        if (/\sintegrity=/.test(tag)) return tag;

        let assetPath: string | null;
        if (tag.startsWith('<script')) {
          assetPath = /\ssrc="\/([^"]+)"/.exec(tag)?.[1] ?? null;
        } else {
          const rel = /\srel="([^"]+)"/.exec(tag)?.[1];
          if (rel !== 'stylesheet' && rel !== 'modulepreload') return tag;
          assetPath = /\shref="\/([^"]+)"/.exec(tag)?.[1] ?? null;
        }
        if (!assetPath) return tag;
        const hash = hashFor(assetPath);
        if (!hash) return tag;
        return tag.replace(/\s*>$/, ` integrity="${hash}">`);
      });

      if (patched !== html) {
        writeFileSync(htmlPath, patched, 'utf-8');
      }
    },
  };
}

/**
 * The game's stylesheet must not hold up what index.html itself draws (Equoria-f0wo0).
 *
 * A browser draws nothing while a stylesheet of <head> is still out, so if the server goes
 * quiet then, the page stays empty and its "taking too long" card cannot show. A
 * stylesheet for no medium is fetched without holding anything up; src/lib/gameStyles.ts
 * waits for it and puts it on before the game draws. It stays in <head>, where Vite adds
 * each page's own stylesheet after it: in <body> it would come last and win over them.
 * Such a stylesheet is fetched last unless its priority is named.
 */
function stylesheetHoldsNothingUpPlugin(): Plugin {
  return {
    name: 'equoria-stylesheet-holds-nothing-up',
    apply: 'build',
    transformIndexHtml: {
      order: 'post', // the links are in the page by then
      handler: (html) =>
        html.replace(
          /<link rel="stylesheet"/g,
          '<link rel="stylesheet" media="not all" fetchpriority="high"'
        ),
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Generates dist/bundle-stats.html after every build for size inspection
    visualizer({ open: false, filename: 'dist/bundle-stats.html', gzipSize: true }),
    stylesheetHoldsNothingUpPlugin(),
    // Inject SRI hashes into index.html (ZAP rule 90003)
    subresourceIntegrityPlugin(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    proxy: {
      '/api': {
        // EQUORIA_BACKEND_PORT lets the E2E stack run when 3001 is occupied
        // by another local app (Equoria-o5hub.1 baseline capture hit this).
        // Default unchanged for normal dev/CI.
        target: `http://localhost:${process.env.EQUORIA_BACKEND_PORT ?? '3001'}`,
        changeOrigin: true,
      },
    },
  },
  build: {
    // Tighten the default (4096 B) so only tiny SVG icons and the like get
    // base64-inlined. Larger assets stay as separate hashed files. This is
    // defense-in-depth for ZAP rule 10094 ("Base64 Disclosure") — the rule
    // fires on any base64 ≥24 chars in a response body, and there is no
    // reason to ship ~4 KB of base64 in CSS when a separate cacheable file
    // is strictly better for performance too.
    assetsInlineLimit: 1024,
    rollupOptions: {
      output: {
        // Split large vendor libraries into cacheable separate chunks.
        // Vite 8 / Rolldown removed the `manualChunks` OBJECT form; the
        // FUNCTION form is still supported and maps the same vendor groups
        // by matching the resolved module id (Equoria-rgjdd).
        manualChunks(id) {
          // Core React runtime — smallest possible initial chunk.
          // react-router (v7 folded react-router-dom into it) shares the
          // vendor-react chunk with react and react-dom.
          if (
            id.includes('/node_modules/react-router/') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('/node_modules/react/')
          ) {
            return 'vendor-react';
          }
          // Data fetching / server state
          if (id.includes('/node_modules/@tanstack/react-query/')) {
            return 'vendor-query';
          }
          // Data visualization — recharts is large (~400KB), lazy routes keep
          // it out of the initial chunk.
          if (id.includes('/node_modules/recharts/')) {
            return 'vendor-charts';
          }
          // (vendor-radix chunk removed — Radix packages fully retired, Equoria-rkgq9;
          //  the native ui/* primitives bundle with the app code.)
          // Icon library
          if (id.includes('/node_modules/lucide-react/')) {
            return 'vendor-icons';
          }
          return undefined;
        },
      },
    },
  },
});
