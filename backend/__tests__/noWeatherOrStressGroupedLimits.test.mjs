/**
 * The grouped reading's limits in
 * scripts/doctrine-checks/check-no-weather-or-stress.mjs (Equoria-wg8tu): a
 * file with more differently formatted text pieces in one paragraph, or more
 * distinct run formattings in one part, than a real document needs is
 * reported, and every word the readings find in it is still reported too
 * (review-1 B1: a tripped limit once dropped the word finding). Plants files
 * in temporary trees outside the repo, removed in afterEach, and scans them in
 * a child process.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from '@jest/globals';
import { makeZip } from './helpers/zipFixture.mjs';

const checkScript = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'scripts',
  'doctrine-checks',
  'check-no-weather-or-stress.mjs',
);
const tempRoots = [];

// Scans `root` in a child node process with a `heapMb` heap (spawnSync waits
// for it to exit). Returns its exit status and the detailed result.
function scanInChild(root, heapMb) {
  const code = [
    'const [scriptUrl, root] = process.argv.slice(1);',
    'const { scanWeatherAndStressDetailed } = await import(scriptUrl);',
    'process.stdout.write(JSON.stringify(scanWeatherAndStressDetailed(root)));',
  ].join('\n');
  const result = spawnSync(
    process.execPath,
    [`--max-old-space-size=${heapMb}`, '--input-type=module', '-e', code, pathToFileURL(checkScript).href, root],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true },
  );
  const detail = result.status === 0 ? JSON.parse(result.stdout) : null;
  return { status: result.status, stderr: result.stderr.slice(-2000), detail };
}

function makeTree() {
  const root = mkdtempSync(path.join(tmpdir(), 'equoria-weather-stress-'));
  tempRoots.push(root);
  writeBytes(root, 'backend/modules/x/ok.mjs', 'ok\n');
  return root;
}

function writeBytes(root, rel, bytes) {
  const full = path.join(root, rel);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, bytes);
}

afterEach(() => {
  while (tempRoots.length > 0) {
    rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
});

const found = detail => detail.violations.map(v => `${v.file}:${v.line}`).sort();

const contentTypes = {
  name: '[Content_Types].xml',
  data: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
};
const pptNs =
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
// A slide whose text body holds `paragraphs` (each <a:p>...</a:p>).
function pptx(root, rel, paragraphs) {
  const slide = `<p:sld ${pptNs}><p:cSld><p:spTree><p:sp><p:txBody>${paragraphs}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;
  writeBytes(root, `docs/features/${rel}`, makeZip([contentTypes, { name: 'ppt/slides/slide1.xml', data: slide }]));
}
const aRun = (text, rPr) => `<a:r>${rPr}<a:t>${text}</a:t></a:r>`;
const size = points100 => `<a:rPr sz="${points100}"/>`;
const softHyphen = String.fromCharCode(0xad);

describe('check-no-weather-or-stress: grouped reading limits keep every word finding (Equoria-wg8tu)', () => {
  it('still finds a word whose letters span the paragraph piece cap, and reports the cap too', () => {
    const root = makeTree();
    // "Wea" and "ther" at one size, 70,000 one-letter pieces between them
    // alternating two other sizes: more pieces than the paragraph cap.
    const middle = Array.from({ length: 70000 }, (_, i) => aRun('x', size(i % 2 ? 1400 : 1500))).join('');
    pptx(root, 'spanPieces.pptx', `<a:p>${aRun('Wea', size(1300))}${middle}${aRun('ther', size(1300))}</a:p>`);
    // The same with a soft hyphen in "ther": only the grouped text searched
    // without invisible characters shows the word, so the cap reported while
    // the grouped text is read must not end the search.
    pptx(
      root,
      'spanHyphen.pptx',
      `<a:p>${aRun('Wea', size(1300))}${middle}${aRun(`th${softHyphen}er`, size(1300))}</a:p>`,
    );
    const child = scanInChild(root, 256);
    expect(child.stderr).toBe('');
    expect(child.status).toBe(0);
    expect(found(child.detail)).toEqual([
      'docs/features/spanHyphen.pptx!/ppt/slides/slide1.xml:0',
      'docs/features/spanHyphen.pptx!/ppt/slides/slide1.xml:1',
      'docs/features/spanPieces.pptx!/ppt/slides/slide1.xml:0',
      'docs/features/spanPieces.pptx!/ppt/slides/slide1.xml:1',
    ]);
    for (const v of child.detail.violations.filter(f => f.line === 0)) {
      expect(v.snippet).toMatch(/paragraph has more than 65536 differently formatted text pieces/);
    }
  });

  it('still finds a word split by other formatting after the part passes the formatting cap, and reports the cap too', () => {
    const root = makeTree();
    // 270,000 one-run paragraphs, one a line, each at its own size: more
    // formattings than the part cap. Then "Wea" and "ther" at one size with
    // "zz" at another between them, on line 270,001.
    const fillers = Array.from({ length: 270000 }, (_, i) => `<a:p>${aRun('x', size(2000 + i))}</a:p>\n`).join('');
    const word = `<a:p>${aRun('Wea', size(1300))}${aRun('zz', size(1500))}${aRun('ther', size(1300))}</a:p>`;
    pptx(root, 'manyFormats.pptx', fillers + word);
    const child = scanInChild(root, 256);
    expect(child.stderr).toBe('');
    expect(child.status).toBe(0);
    expect(found(child.detail)).toEqual([
      'docs/features/manyFormats.pptx!/ppt/slides/slide1.xml:0',
      'docs/features/manyFormats.pptx!/ppt/slides/slide1.xml:270001',
    ]);
    expect(child.detail.violations.find(v => v.line === 0).snippet).toMatch(
      /more than 262144 distinct run formattings/,
    );
  });
});
