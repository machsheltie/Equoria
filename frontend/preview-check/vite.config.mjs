import react from '@vitejs/plugin-react';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const here = import.meta.dirname;
const [page, side] = process.env.PREVIEW.split('-');
// The game's own index.html, for its fonts.
const html = readFileSync(path.join(here, '../index.html'), 'utf8');
if (!html.includes('/src/main.tsx')) throw new Error('main script not found');
writeFileSync(path.join(here, 'index.html'), html.replace('/src/main.tsx', '/entry.tsx'));
writeFileSync(path.join(here, 'entry.tsx'), `import './${page}';\n`);
export default {
  root: here,
  publicDir: false,
  css: { postcss: path.join(here, '..') },
  plugins: [react()],
  resolve: { alias: { '@': path.join(here, side === 'old' ? 'oldsrc/frontend/src' : '../src') } },
  build: { outDir: path.join(here, `dist-${page}-${side}`), emptyOutDir: true },
};
