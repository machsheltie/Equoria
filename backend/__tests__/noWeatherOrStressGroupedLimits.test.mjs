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

  it('stops collecting the pieces of a paragraph at the cap, and reports the cap', () => {
    // One paragraph of 400,000 one-letter pieces cycling three sizes, with
    // "Wea" and "ther" at a fourth size at its two ends: six times the cap.
    const middle = Array.from({ length: 400000 }, (_, i) => aRun('x', size(1400 + (i % 3) * 100))).join('');
    const slide = `<p:sld ${pptNs}><p:cSld><p:spTree><p:sp><p:txBody><a:p>${aRun('Wea', size(1300))}${middle}${aRun('ther', size(1300))}</a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;
    const root = makeTree();
    const xmlFile = path.join(root, 'slide1.xml');
    writeFileSync(xmlFile, slide);
    // The grouped reading of the part, through the check's test seam, in a
    // child process: the most pieces it held at once, and its limits.
    const code = [
      'const [scriptUrl, file] = process.argv.slice(1);',
      'const { readFileSync } = await import("node:fs");',
      'const { groupedReadingProbe } = await import(scriptUrl);',
      'const probe = groupedReadingProbe(readFileSync(file, "utf8"));',
      'process.stdout.write(JSON.stringify({ pieceSlots: probe.pieceSlots, limits: probe.limits }));',
    ].join('\n');
    const result = spawnSync(
      process.execPath,
      ['--max-old-space-size=256', '--input-type=module', '-e', code, pathToFileURL(checkScript).href, xmlFile],
      { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, windowsHide: true },
    );
    expect(result.stderr.slice(-2000)).toBe('');
    expect(result.status).toBe(0);
    const probe = JSON.parse(result.stdout);
    // Collection stops at the cap: never room for more than 65,536 pieces.
    expect(probe.pieceSlots).toBeGreaterThan(0);
    expect(probe.pieceSlots).toBeLessThanOrEqual(65536);
    // And the file is reported (fails closed).
    expect(probe.limits).toEqual([
      'a paragraph has more than 65536 differently formatted text pieces; words split across them cannot be judged, so simplify its formatting',
    ]);
  }, 120000);

  it('past the paragraph cap still judges every word of a group as the whole grouped text does', () => {
    const root = makeTree();
    const filler = (count, first) =>
      Array.from({ length: count }, (_, i) => aRun('x', size(first + (i % 3) * 100))).join('');
    // Line 1: "Wea" ... "ther" at one size across twice the cap: a word.
    // Line 2: "Seam" ... "st" ... "ress" at one size past the cap: the real
    // word seamstress, never a finding. Line 3: "seam" ... "st" ... "ress"
    // ... "y" at one size past the cap: seamstressy is no real word, so a
    // finding.
    const paragraphs = [
      `<a:p>${aRun('Wea', size(1300))}${filler(140000, 1400)}${aRun('ther', size(1300))}</a:p>`,
      `<a:p>${aRun('Seam', size(1700))}${filler(70000, 1400)}${aRun('st', size(1700))}${filler(5, 1400)}${aRun('ress', size(1700))}</a:p>`,
      `<a:p>${aRun('seam', size(1700))}${filler(70000, 1400)}${aRun('st', size(1700))}${filler(5, 1400)}${aRun('ress', size(1700))}${filler(5, 1400)}${aRun('y', size(1700))}</a:p>`,
    ];
    pptx(root, 'pastCap.pptx', paragraphs.join(''));
    // Only the grouped text without invisible characters shows the word:
    // "st", "&shy" and "y;ress" at one size past the cap read as st&shy;ress,
    // and the &shy; reference is invisible.
    pptx(
      root,
      'pastCapHidden.pptx',
      `<a:p>${aRun('st', size(1300))}${filler(70000, 1400)}${aRun('&amp;sh', size(1300))}${filler(5, 1400)}${aRun('y;ress', size(1300))}</a:p>`,
    );
    const child = scanInChild(root, 256);
    expect(child.stderr).toBe('');
    expect(child.status).toBe(0);
    expect(found(child.detail)).toEqual([
      'docs/features/pastCap.pptx!/ppt/slides/slide1.xml:0',
      'docs/features/pastCap.pptx!/ppt/slides/slide1.xml:1',
      'docs/features/pastCap.pptx!/ppt/slides/slide1.xml:3',
      'docs/features/pastCapHidden.pptx!/ppt/slides/slide1.xml:0',
      'docs/features/pastCapHidden.pptx!/ppt/slides/slide1.xml:1',
    ]);
  }, 120000);

  it('past the paragraph cap still strips an astral invisible character split across two pieces of a group, for every one the check strips', () => {
    const root = makeTree();
    const filler = count => Array.from({ length: count }, (_, i) => aRun('x', size(2000 + (i % 3) * 100))).join('');
    // Review-3's reproduction: "wea", the high half of U+E0001, a decoy group,
    // the low half, more pieces than the cap, then "ther", all but the decoy
    // at one size. The whole grouped text joins the halves into one invisible
    // character and shows "weather".
    pptx(
      root,
      'splitTag.pptx',
      `<a:p>${aRun('wea', size(1300))}${aRun('&#xDB40;', size(1300))}${aRun('x', size(1500))}${aRun('&#xDC01;', size(1300))}${filler(65600)}${aRun('ther', size(1300))}</a:p>`,
    );
    // Every astral character the check strips as invisible (Unicode's
    // default ignorable code points above U+FFFF), each split between two
    // pieces of one group with a decoy group between them, one per line:
    // before the cap is reached (the kept pieces, judged at the cap) and
    // after it (judged as they come).
    const invisible = /\p{Default_Ignorable_Code_Point}/u;
    const astral = [];
    for (let code = 0x10000; code <= 0x10ffff; code++) {
      if (invisible.test(String.fromCodePoint(code))) {
        astral.push(code);
      }
    }
    expect(astral.length).toBeGreaterThan(4000);
    const split = astral
      .map(code => {
        const high = 0xd800 + ((code - 0x10000) >> 10);
        const low = 0xdc00 + ((code - 0x10000) & 0x3ff);
        const hex = unit => `&#x${unit.toString(16)};`;
        return `${aRun(`wea${hex(high)}`, size(1300))}${aRun('x', size(1500))}${aRun(`${hex(low)}ther&#10;`, size(1300))}`;
      })
      .join('');
    pptx(root, 'splitBeforeCap.pptx', `<a:p>${split}${filler(65600)}</a:p>`);
    pptx(root, 'splitAfterCap.pptx', `<a:p>${filler(65600)}${split}</a:p>`);
    const child = scanInChild(root, 256);
    expect(child.stderr).toBe('');
    expect(child.status).toBe(0);
    const cap = /paragraph has more than 65536 differently formatted text pieces/;
    // A file's findings: the line of each listed one, the cap as 0, and the
    // count of those not listed.
    const lines = file =>
      child.detail.violations
        .filter(v => v.file.startsWith(`docs/features/${file}`))
        .map(v => (v.line === 0 && !cap.test(v.snippet) ? v.snippet.replace(/ more finding.*/, '') : v.line));
    expect(lines('splitTag.pptx')).toEqual([0, 1]);
    // One word per line, lines 1 to 4,108, and the cap: at most 50 findings
    // are listed per file (the cap, then lines 1 to 49), the rest counted.
    const listed = [0, ...Array.from({ length: 49 }, (_, i) => i + 1), String(astral.length + 1 - 50)];
    expect(lines('splitBeforeCap.pptx')).toEqual(listed);
    expect(lines('splitAfterCap.pptx')).toEqual(listed);
  }, 180000);

  it('past the paragraph cap reports each word on the line the whole grouped text has it, when the paragraph holds line breaks', () => {
    const root = makeTree();
    const filler = count => Array.from({ length: count }, (_, i) => aRun('x', size(2000 + (i % 3) * 100))).join('');
    const over = filler(70000);
    // Each split word's halves at one size with another size between them,
    // so only the grouped text joins them. A line break (&#10;) in a later
    // group: the whole grouped text has the word on the paragraph's first
    // line.
    pptx(
      root,
      'breakAfter.pptx',
      `<a:p>${aRun('Wea', size(1300))}${aRun('x', size(1500))}${aRun('ther', size(1300))}${over}${aRun('&#10;y', size(1600))}</a:p>`,
    );
    // Two words on two lines: both lines are reported.
    pptx(
      root,
      'twoLines.pptx',
      `<a:p>${aRun('Wea', size(1300))}${aRun('&#10;', size(1500))}${aRun('ther', size(1300))}${over}${aRun('st', size(1600))}${aRun('x', size(1700))}${aRun('ress', size(1600))}</a:p>`,
    );
    // A word on line 1, and on line 2 one only the text without invisible
    // characters shows: the text with them is searched first and shows a
    // word, so only line 1 is reported.
    pptx(
      root,
      'shownSecond.pptx',
      `<a:p>${aRun('Wea', size(1300))}${aRun('&#10;', size(1500))}${aRun('ther', size(1300))}${over}${aRun(`st${softHyphen}`, size(1600))}${aRun('x', size(1700))}${aRun('ress', size(1600))}</a:p>`,
    );
    // Two words only the text without invisible characters shows, on two
    // lines: both are reported.
    pptx(
      root,
      'shownTwo.pptx',
      `<a:p>${aRun(`Wea${softHyphen}`, size(1300))}${aRun('&#10;', size(1500))}${aRun('ther', size(1300))}${over}${aRun(`st${softHyphen}`, size(1600))}${aRun('x', size(1700))}${aRun('ress', size(1600))}</a:p>`,
    );
    const child = scanInChild(root, 256);
    expect(child.stderr).toBe('');
    expect(child.status).toBe(0);
    expect(found(child.detail)).toEqual([
      'docs/features/breakAfter.pptx!/ppt/slides/slide1.xml:0',
      'docs/features/breakAfter.pptx!/ppt/slides/slide1.xml:1',
      'docs/features/shownSecond.pptx!/ppt/slides/slide1.xml:0',
      'docs/features/shownSecond.pptx!/ppt/slides/slide1.xml:1',
      'docs/features/shownTwo.pptx!/ppt/slides/slide1.xml:0',
      'docs/features/shownTwo.pptx!/ppt/slides/slide1.xml:1',
      'docs/features/shownTwo.pptx!/ppt/slides/slide1.xml:2',
      'docs/features/twoLines.pptx!/ppt/slides/slide1.xml:0',
      'docs/features/twoLines.pptx!/ppt/slides/slide1.xml:1',
      'docs/features/twoLines.pptx!/ppt/slides/slide1.xml:2',
    ]);
  }, 180000);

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
