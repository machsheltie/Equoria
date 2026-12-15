/**
 * Behaviour of scripts/doctrine-checks/check-no-weather-or-stress.mjs on crafted
 * content (Equoria-3vx0w fix round 2): bounded memory and time for XML entity
 * decoding, a capped violation list and CLI report, zip directories that
 * disagree with their end record, media-named text, and Office XML joins
 * (CDATA, parts with any name, block and break elements); and (Equoria-3vx0w.1)
 * zero-padded references, whitespace between Office runs, and references in
 * top-level files; and (Equoria-3vx0w.2) whitespace PowerPoint shows, HTML
 * entries in archives, Seamstress split across runs (flagged), and words hidden
 * by invisible characters or hidden Word text. Split from
 * noWeatherOrStressArchiveLimits.test.mjs to keep each file under the
 * test-size threshold.
 *
 * The memory and time tests scan in a child node process with a 512 MB heap
 * and read its peak resident memory, so the measure covers only the scan.
 * Crafted files are planted in temporary trees outside the repo, removed in
 * afterEach.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from '@jest/globals';
import { scanWeatherAndStressDetailed } from '../../scripts/doctrine-checks/check-no-weather-or-stress.mjs';
import { makeZip } from './helpers/zipFixture.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const checkScript = path.join(repoRoot, 'scripts', 'doctrine-checks', 'check-no-weather-or-stress.mjs');
const tempRoots = [];

function makeTree(files) {
  const root = mkdtempSync(path.join(tmpdir(), 'equoria-weather-stress-'));
  tempRoots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    writeBytes(root, rel, content);
  }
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

const megabyte = 1024 * 1024;

// Scans `root` in a child node process with a 512 MB heap. Returns its exit
// status, the scan's wall time, the child's peak resident memory, and the
// detailed result.
function scanInChild(root) {
  const code = [
    'const [scriptUrl, root] = process.argv.slice(1);',
    'const { scanWeatherAndStressDetailed } = await import(scriptUrl);',
    'const started = Date.now();',
    'const detail = scanWeatherAndStressDetailed(root);',
    'const ms = Date.now() - started;',
    'const peakBytes = process.resourceUsage().maxRSS * 1024;',
    'process.stdout.write(JSON.stringify({ ms, peakBytes, detail }));',
  ].join('\n');
  const result = spawnSync(
    process.execPath,
    ['--max-old-space-size=512', '--input-type=module', '-e', code, pathToFileURL(checkScript).href, root],
    { encoding: 'utf8', maxBuffer: 64 * megabyte, windowsHide: true },
  );
  const parsed = result.status === 0 ? JSON.parse(result.stdout) : null;
  return { status: result.status, stderr: result.stderr.slice(-2000), ...parsed };
}

// The local-entry part of a zip (everything before its central directory).
const localPart = zip => zip.subarray(0, zip.readUInt32LE(zip.length - 22 + 16));

// A zip whose entries use data descriptors (flag bit 3): sizes are 0 in the
// local header and follow the data, with or without the optional signature.
function makeDescriptorZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data, signed } of entries) {
    const nameBuf = Buffer.from(name);
    const body = Buffer.from(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 6);
    local.writeUInt16LE(nameBuf.length, 26);
    const descriptor = Buffer.alloc(signed ? 16 : 12);
    if (signed) {
      descriptor.writeUInt32LE(0x08074b50, 0);
    }
    descriptor.writeUInt32LE(body.length, signed ? 8 : 4);
    descriptor.writeUInt32LE(body.length, signed ? 12 : 8);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 8);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(body.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, body, descriptor);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + body.length + descriptor.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const found = detail => detail.violations.map(v => `${v.file}:${v.line}`).sort();

describe('check-no-weather-or-stress: bounded work and report size', () => {
  it('decodes XML entities in bounded memory and time: six 65 KB .docx files of 4 x 16 MB &lt; entries', () => {
    // Each entry inflates to 16 MB of &lt; (4 M references), under the
    // per-entry limit. The global-replace decode peaked at 1.4 GB per entry
    // and took 36 s for these six files.
    const entries = [0, 1, 2, 3].map(n => ({
      name: `word/part${n}.xml`,
      data: Buffer.from('&lt;'.repeat(4 * megabyte)),
    }));
    const zip = makeZip(entries);
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    for (let n = 0; n < 6; n++) {
      writeBytes(root, `docs/features/lt${n}.docx`, zip);
    }
    // A mention behind references after a long run of them is still found.
    writeBytes(
      root,
      'docs/features/after.docx',
      makeZip([{ name: 'word/document.xml', data: `${'&lt;'.repeat(megabyte)}We&#97;th&#x65;r` }]),
    );

    const run = scanInChild(root);
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(found(run.detail)).toEqual(['docs/features/after.docx!/word/document.xml:1']);
    expect(run.peakBytes).toBeLessThan(500 * megabyte);
    // 15 s leaves room for a laptop loaded by another run (about 2.5 s here)
    // and still fails the 36 s regression (Equoria-3vx0w.1 m7).
    expect(run.ms).toBeLessThan(15000);
  });

  it('caps the violations per file: three 98 KB .docx files of 4 x 16 MB "stress" lines give a short report', () => {
    // 4 entries of 16 MB - 1 of "stress\n": 9 586 980 matching lines per file.
    // Listing every one ran the gate out of heap with three files.
    const lines = Math.floor((16 * megabyte - 1) / 7);
    const body = Buffer.from('stress\n'.repeat(lines));
    const zip = makeZip([0, 1, 2, 3].map(n => ({ name: `word/s${n}.txt`, data: body })));
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    for (let n = 0; n < 3; n++) {
      writeBytes(root, `docs/features/v${n}.docx`, zip);
    }

    const run = scanInChild(root);
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(run.detail.findingCount).toBe(3 * 4 * lines);
    expect(run.detail.violations).toHaveLength(3 * 51);
    for (let n = 0; n < 3; n++) {
      const file = run.detail.violations.filter(v => v.file.startsWith(`docs/features/v${n}.docx`));
      expect(file).toHaveLength(51);
      expect(file.slice(0, 50).every(v => v.file === `docs/features/v${n}.docx!/word/s0.txt` && v.line > 0)).toBe(true);
      expect(file[50]).toEqual({
        file: `docs/features/v${n}.docx`,
        line: 0,
        snippet: `${4 * lines - 50} more finding(s) in this file are not listed (at most 50 are listed per file)`,
      });
    }
    expect(run.peakBytes).toBeLessThan(500 * megabyte);
    // About 2.8 s here; the uncapped list ran out of heap (Equoria-3vx0w.1 m7).
    expect(run.ms).toBeLessThan(15000);
  });

  it('prints at most 200 entries through the CLI, with the total count, and still exits 1', () => {
    const cliFiles = [
      'backend/modules/x/a.mjs',
      'frontend/src/a.ts',
      'frontend/public/a.json',
      'frontend/index.html',
      'docs/features/a.md',
      'docs/design-system/a.md',
      'docs/api-contracts-backend/a.md',
      'packages/database/prisma/schema.prisma',
      'packages/database/prisma/models/identity.prisma',
    ];
    const sixtyMentions = 'weather\n'.repeat(60);
    const root = makeTree({
      ...Object.fromEntries(cliFiles.map(rel => [rel, 'ok\n'])),
      ...Object.fromEntries([0, 1, 2, 3, 4].map(n => [`backend/modules/x/m${n}.mjs`, sixtyMentions])),
    });
    for (const rel of [
      'scripts/doctrine-checks/check-no-weather-or-stress.mjs',
      'scripts/lib/doctrine-scan-patterns.mjs',
      'scripts/lib/prismaSchemaFiles.mjs',
    ]) {
      mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      cpSync(path.join(repoRoot, rel), path.join(root, rel));
    }
    const result = spawnSync(
      process.execPath,
      [path.join(root, 'scripts', 'doctrine-checks', 'check-no-weather-or-stress.mjs')],
      {
        cwd: root,
        encoding: 'utf8',
        windowsHide: true,
      },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('FAIL — 300 finding(s)');
    const printed = result.stderr.split('\n').filter(line => /^ {2}\S+:\d+ {2}/.test(line));
    expect(printed).toHaveLength(200);
    expect(result.stderr).toContain('... and 55 more entries, not printed');
    expect(result.stderr).toContain('backend/modules/x/m0.mjs:0  10 more finding(s) in this file are not listed');
  });
});

describe('check-no-weather-or-stress: zip directories that disagree with their end record', () => {
  it('reports an archive whose end record lists fewer entries than its directory holds', () => {
    const zip = makeZip([
      { name: 'a.txt', data: 'ok\n' },
      { name: 'w.txt', data: 'weather\n' },
    ]);
    const end = zip.length - 22;
    zip.writeUInt16LE(1, end + 8);
    zip.writeUInt16LE(1, end + 10);
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    writeBytes(root, 'docs/features/c.docx', zip);
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual(['docs/features/c.docx:0']);
    expect(detail.violations[0].snippet).toContain('the end record lists 1 entries');
  });

  it('reports a local entry no directory record lists, data after the end record, and searches the archive comment', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    // A stored "weather" entry placed before an archive whose directory lists only a.txt.
    const hidden = localPart(makeZip([{ name: 'hidden.txt', data: 'weather\n', stored: true }]));
    const visible = makeZip([{ name: 'a.txt', data: 'ok\n' }]);
    const end = visible.length - 22;
    const directoryStart = visible.readUInt32LE(end + 16);
    visible.writeUInt32LE(visible.readUInt32LE(directoryStart + 42) + hidden.length, directoryStart + 42);
    visible.writeUInt32LE(directoryStart + hidden.length, end + 16);
    writeBytes(root, 'docs/features/hidden.docx', Buffer.concat([hidden, visible]));
    writeBytes(
      root,
      'frontend/public/tail.zip',
      Buffer.concat([makeZip([{ name: 'a.txt', data: 'ok\n' }]), Buffer.from('weather\n')]),
    );
    const commented = makeZip([{ name: 'a.txt', data: 'ok\n' }]);
    const comment = Buffer.from('packed on a stress test day');
    commented.writeUInt16LE(comment.length, commented.length - 22 + 20);
    writeBytes(root, 'frontend/public/comment.zip', Buffer.concat([commented, comment]));
    // Data descriptors, with and without their signature, are part of their entry.
    writeBytes(
      root,
      'frontend/public/descriptors.zip',
      makeDescriptorZip([
        { name: 'a.txt', data: 'ok\n', signed: true },
        { name: 'b.txt', data: 'weather\n', signed: false },
        { name: 'c.txt', data: 'ok\n', signed: false },
      ]),
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'docs/features/hidden.docx:0',
      'frontend/public/comment.zip!/(archive comment):1',
      'frontend/public/descriptors.zip!/b.txt:1',
      'frontend/public/tail.zip:0',
    ]);
    const snippet = file => detail.violations.find(v => v.file === file).snippet;
    expect(snippet('docs/features/hidden.docx')).toContain('outside every listed entry');
    expect(snippet('frontend/public/tail.zip')).toContain('data after the end record');
  });
});

describe('check-no-weather-or-stress: media-named text and Office XML joins', () => {
  it('searches media-named files whose content after the signature is text: Latin-1 after GIF or ID3, UTF-16 after a font or PNG signature', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    writeBytes(root, 'frontend/public/a.gif', Buffer.from('GIF89a weather caf\xe9\n', 'latin1'));
    writeBytes(root, 'frontend/public/a.mp3', Buffer.from('ID3 stress \xe9', 'latin1'));
    writeBytes(
      root,
      'frontend/public/a.ttf',
      Buffer.concat([Buffer.from([0, 1, 0, 0]), Buffer.from('weather', 'utf16le')]),
    );
    writeBytes(
      root,
      'frontend/public/b.png',
      Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.from('a stress line\n', 'utf16le'),
      ]),
    );
    // Latin-1 text past the first 4 KB with one stray NUL: the whole file is
    // read, and it is text, not media.
    const latinText = Buffer.from('caf\xe9 and pasture weather '.repeat(250), 'latin1');
    writeBytes(root, 'frontend/public/c.gif', Buffer.concat([Buffer.from('GIF89a'), latinText, Buffer.from([0])]));
    // A text-like first 4 KB followed by dense binary data: the whole file is
    // read, and it is media.
    writeBytes(
      root,
      'frontend/public/d.gif',
      Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(5000, 0xe9), Buffer.alloc(200, 0)]),
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'frontend/public/a.gif:0',
      'frontend/public/a.gif:1',
      'frontend/public/a.mp3:0',
      'frontend/public/a.mp3:1',
      'frontend/public/a.ttf:0',
      'frontend/public/a.ttf:1',
      // The PNG signature's own CR LF and LF bytes end lines 1 and 2.
      'frontend/public/b.png:0',
      'frontend/public/b.png:3',
      'frontend/public/c.gif:0',
      'frontend/public/c.gif:1',
    ]);
  });

  it('joins runs through CDATA and in parts whose names do not end in .xml, but never across headings, cells, tabs or breaks', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    const doc = (rel, name, xml) => writeBytes(root, rel, makeZip([{ name, data: xml }]));
    doc(
      'docs/features/cdata.docx',
      'word/document.xml',
      '<w:p><w:r><w:t>Wea</w:t></w:r><w:r><w:t><![CDATA[ther]]></w:t></w:r></w:p>',
    );
    doc(
      'docs/features/cdataGt.docx',
      'word/document.xml',
      '<w:p><w:r><w:t><![CDATA[a > b, str]]></w:t></w:r><w:r><w:t>ess</w:t></w:r></w:p>',
    );
    doc(
      'docs/features/part.docx',
      'word/document.dat',
      '<w:p><w:r><w:t>Str</w:t></w:r><w:r><w:t>ess</w:t></w:r></w:p>',
    );
    doc(
      'docs/features/heading.odt',
      'content.xml',
      '<office:text><text:h>Wea</text:h><text:p>ther</text:p></office:text>',
    );
    doc('docs/features/tab.docx', 'word/document.xml', '<w:p><w:r><w:t>Wea</w:t><w:tab/><w:t>ther</w:t></w:r></w:p>');
    doc(
      'docs/features/break.docx',
      'word/document.xml',
      '<w:p><w:r><w:t>Str</w:t><w:br w:type="page"/><w:t>ess</w:t></w:r></w:p>',
    );
    doc(
      'docs/features/cells.xlsx',
      'xl/worksheets/sheet1.xml',
      '<row><c t="inlineStr"><is><t>Wea</t></is></c><c t="inlineStr"><is><t>ther</t></is></c></row>',
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'docs/features/cdata.docx!/word/document.xml:1',
      'docs/features/cdataGt.docx!/word/document.xml:1',
      'docs/features/part.docx!/word/document.dat:1',
    ]);
  });
});

describe('check-no-weather-or-stress: character references and run joins (Equoria-3vx0w.1)', () => {
  it('decodes numeric references with any number of leading zeros', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    const doc = (rel, xml) => writeBytes(root, rel, makeZip([{ name: 'word/document.xml', data: xml }]));
    doc('docs/features/padHex.docx', '<w:p><w:r><w:t>We&#x0000061;ther</w:t></w:r></w:p>');
    doc('docs/features/padDecimal.docx', '<w:p><w:r><w:t>S&#000000116;ress</w:t></w:r></w:p>');
    doc('docs/features/padMany.docx', `<w:p><w:r><w:t>We&#x${'0'.repeat(40)}61;ther</w:t></w:r></w:p>`);
    // Leading zeros never count as digits; past the largest code point the
    // reference stays as written.
    doc('docs/features/outOfRange.docx', '<w:p><w:r><w:t>We&#x0110061;ther</w:t></w:r></w:p>');
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'docs/features/padDecimal.docx!/word/document.xml:1',
      'docs/features/padHex.docx!/word/document.xml:1',
      'docs/features/padMany.docx!/word/document.xml:1',
    ]);
  });

  it('joins Office Open XML runs separated by whitespace that Word does not show, but not a space Word or an ODF file shows', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    const wordDoc = body =>
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;
    const doc = (rel, name, xml) => writeBytes(root, rel, makeZip([{ name, data: xml }]));
    doc(
      'docs/features/spaceGap.docx',
      'word/document.xml',
      wordDoc('<w:p><w:r><w:t>Wea</w:t></w:r> <w:r><w:t>ther</w:t></w:r></w:p>'),
    );
    doc(
      'docs/features/tabGap.docx',
      'word/document.xml',
      wordDoc('<w:p><w:r><w:t>Str</w:t></w:r>\t<w:r><w:t>ess</w:t></w:r></w:p>'),
    );
    // Without xml:space="preserve", Word drops a w:t's leading and trailing whitespace.
    doc(
      'docs/features/trimmed.docx',
      'word/document.xml',
      wordDoc('<w:p><w:r><w:t>Wea </w:t></w:r><w:r><w:t> </w:t></w:r><w:r><w:t> ther</w:t></w:r></w:p>'),
    );
    doc(
      'docs/features/shared.xlsx',
      'xl/sharedStrings.xml',
      '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><r><t>Wea</t></r> <r><t>ther</t></r></si></sst>',
    );
    // Shown with a space: preserved whitespace in Word, and a space between spans in ODF.
    doc(
      'docs/features/preserved.docx',
      'word/document.xml',
      wordDoc('<w:p><w:r><w:t xml:space="preserve">Wea </w:t></w:r><w:r><w:t>ther</w:t></w:r></w:p>'),
    );
    doc(
      'docs/features/spans.odt',
      'content.xml',
      '<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"><office:body><office:text><text:p><text:span>Wea</text:span> <text:span>ther</text:span></text:p></office:text></office:body></office:document-content>',
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'docs/features/shared.xlsx!/xl/sharedStrings.xml:1',
      'docs/features/spaceGap.docx!/word/document.xml:1',
      'docs/features/tabGap.docx!/word/document.xml:1',
      'docs/features/trimmed.docx!/word/document.xml:1',
    ]);
  });

  it('decodes character references in top-level files, where browsers, JSX and Markdown render them', () => {
    const root = makeTree({
      'backend/modules/x/ok.mjs': 'ok\n',
      'frontend/public/a.svg': '<svg>\n<text>We&#97;ther</text>\n</svg>\n',
      'frontend/public/pad.svg': '<svg><text>We&#x00000061;ther</text></svg>\n',
      'frontend/index.html': '<html>\n<title>S&#x74;ress</title>\n</html>\n',
      // HTML decodes a numeric reference without its ';'.
      'frontend/public/b.html': '<p>We&#97ther</p>\n',
      'frontend/public/c.xml': '<a>S&#116;ress</a>\n',
      'frontend/src/a.tsx': 'export const A = () => <p>We&#97;ther</p>;\n',
      'frontend/src/b.jsx': 'export const B = () => <p title="S&#116;ress" />;\n',
      'docs/features/a.md': 'Calm\n&#87;eather\n',
      // HTML built in code (an email body).
      'backend/modules/x/mail.mjs': "export const body = '<b>S&#x74;ress-free</b>';\n",
    });
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'backend/modules/x/mail.mjs:1',
      'docs/features/a.md:2',
      'frontend/index.html:2',
      'frontend/public/a.svg:2',
      'frontend/public/b.html:1',
      'frontend/public/c.xml:1',
      'frontend/public/pad.svg:1',
      'frontend/src/a.tsx:1',
      'frontend/src/b.jsx:1',
    ]);
  });
});

describe('check-no-weather-or-stress: shown whitespace, split real words and hidden characters (Equoria-3vx0w.2)', () => {
  const wordNs = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const drawingNs = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
  const wordDoc = body => `<w:document ${wordNs}><w:body>${body}</w:body></w:document>`;
  const slide = body => `<p:sld ${drawingNs}><p:txBody>${body}</p:txBody></p:sld>`;

  // Round 1 kept these apart (clean). Review-1 finding 4 and the fail-closed ruling
  // (round 2): the trimmed reading is searched too, so every case is a finding.
  it('searches a:t, an inherited xml:space and document properties trimmed too, so runs a reader may show joined are flagged', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    const doc = (rel, name, xml) => writeBytes(root, rel, makeZip([{ name, data: xml }]));
    // Apart in the kept reading, joined in the trimmed one: "Brush his tresses",
    // "Don't sweat her", "his tresses".
    doc(
      'docs/features/shownSpace.pptx',
      'ppt/slides/slide1.xml',
      slide('<a:p><a:r><a:t>Brush his </a:t></a:r><a:r><a:rPr i="1"/><a:t>tresses</a:t></a:r></a:p>'),
    );
    doc(
      'docs/features/chart.docx',
      'word/charts/chart1.xml',
      `<c:chartSpace ${drawingNs}><a:p><a:r><a:t>Don't sweat </a:t></a:r><a:r><a:t>her</a:t></a:r></a:p></c:chartSpace>`,
    );
    doc(
      'docs/features/inherited.docx',
      'word/document.xml',
      wordDoc('<w:p xml:space="preserve"><w:r><w:t>his </w:t></w:r><w:r><w:t>tresses</w:t></w:r></w:p>'),
    );
    // Separate document properties, joined like any other elements.
    doc(
      'docs/features/core.docx',
      'docProps/core.xml',
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Wea</dc:title><dc:subject>ther</dc:subject></cp:coreProperties>',
    );
    // Shown joined: whitespace between elements is never content, whatever
    // xml:space says, and xml:space="default" on a w:t ends an ancestor's preserve.
    doc(
      'docs/features/slideGap.pptx',
      'ppt/slides/slide1.xml',
      slide('<a:p><a:r><a:t>Wea</a:t></a:r> <a:r><a:t>ther</a:t></a:r></a:p>'),
    );
    doc(
      'docs/features/preserveGap.docx',
      'word/document.xml',
      wordDoc('<w:p xml:space="preserve"><w:r><w:t>Str</w:t></w:r> <w:r> <w:t>ess</w:t></w:r></w:p>'),
    );
    doc(
      'docs/features/defaultInside.docx',
      'word/document.xml',
      wordDoc(
        '<w:p xml:space="preserve"><w:r><w:t xml:space="default">Wea </w:t></w:r><w:r><w:t>ther</w:t></w:r></w:p>',
      ),
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'docs/features/chart.docx!/word/charts/chart1.xml:1',
      'docs/features/core.docx!/docProps/core.xml:1',
      'docs/features/defaultInside.docx!/word/document.xml:1',
      'docs/features/inherited.docx!/word/document.xml:1',
      'docs/features/preserveGap.docx!/word/document.xml:1',
      'docs/features/shownSpace.pptx!/ppt/slides/slide1.xml:1',
      'docs/features/slideGap.pptx!/ppt/slides/slide1.xml:1',
    ]);
  });

  it('decodes numeric references without their ; in HTML and SVG entries inside archives', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    writeBytes(root, 'frontend/public/site.zip', makeZip([{ name: 'index.html', data: '<p>We&#97ther</p>\n' }]));
    writeBytes(
      root,
      'frontend/public/art.zip',
      makeZip([{ name: 'a.svg', data: '<svg><text>S&#116ress</text></svg>\n' }]),
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual(['frontend/public/art.zip!/a.svg:1', 'frontend/public/site.zip!/index.html:1']);
  });

  // Rounds 1-2 allowed seam, seamLines and seamRef (clean). Round 3 (review-2,
  // orchestrator ruling): the split-Seamstress allowance (bead item 4) is
  // withdrawn, so every split Seamstress is a finding, as on base.
  it('flags Seamstress split across Word runs, as well as stress the runs do not join into it', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    const contentTypes = {
      name: '[Content_Types].xml',
      data: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    };
    const doc = (rel, body) =>
      writeBytes(root, rel, makeZip([contentTypes, { name: 'word/document.xml', data: wordDoc(body) }]));
    doc('docs/features/seam.docx', '<w:p><w:r><w:t>The Seam</w:t></w:r><w:r><w:t>stress sews</w:t></w:r></w:p>');
    doc(
      'docs/features/seamLines.docx',
      '<w:p>\n<w:r>\n<w:t>Two seam</w:t>\n</w:r>\n<w:r w:rsidR="00AB12">\n<w:t>stress</w:t>\n</w:r>\n<w:r>\n<w:t>es</w:t>\n</w:r>\n</w:p>',
    );
    doc('docs/features/seamRef.docx', '<w:p><w:r><w:t>Seam</w:t></w:r><w:r><w:t>&#115;tress</w:t></w:r></w:p>');
    // Not the real word: separate paragraphs, a longer word, capitalised Stress,
    // and a banned word inside the tags between the runs.
    doc('docs/features/twoParas.docx', '<w:p><w:r><w:t>Seam</w:t></w:r></w:p><w:p><w:r><w:t>stress</w:t></w:r></w:p>');
    doc('docs/features/longer.docx', '<w:p><w:r><w:t>Seam</w:t></w:r><w:r><w:t>stressRate</w:t></w:r></w:p>');
    doc('docs/features/capital.docx', '<w:p><w:r><w:t>seam</w:t></w:r><w:r><w:t>Stress</w:t></w:r></w:p>');
    doc(
      'docs/features/tagWord.docx',
      '<w:p><w:r><w:t>Seam</w:t></w:r><w:r><w:rPr><w:rStyle w:val="Weather"/></w:rPr><w:t>stress</w:t></w:r></w:p>',
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'docs/features/capital.docx!/word/document.xml:1',
      'docs/features/longer.docx!/word/document.xml:1',
      'docs/features/seam.docx!/word/document.xml:1',
      'docs/features/seamLines.docx!/word/document.xml:6',
      'docs/features/seamRef.docx!/word/document.xml:1',
      'docs/features/tagWord.docx!/word/document.xml:1',
      'docs/features/twoParas.docx!/word/document.xml:1',
    ]);
  });

  it('finds a word hidden by a soft hyphen, zero-width characters, hidden Word text or a field code', () => {
    const root = makeTree({
      'backend/modules/x/ok.mjs': 'ok\n',
      'frontend/public/shy.html': '<p>Wea&shy;ther</p>\n<p>S&shytress</p>\n',
      'frontend/public/zwsp.html': '<p>Calm</p>\n<p>Wea&ZeroWidthSpace;ther</p>\n',
      'frontend/src/zw.tsx': 'export const A = () => <p>Wea​ther and S⁠tress</p>;\n',
      'frontend/src/softRef.tsx': 'export const B = () => <p>Str&#xAD;ess</p>;\n',
      // Round 1 allowed a soft hyphen inside the allowed word; round 2 (review-1
      // finding 3) allows no character inside it, so it is a finding.
      'frontend/src/seam.tsx': 'export const C = () => <p>Seam­stress</p>;\n',
    });
    const doc = (rel, body) => writeBytes(root, rel, makeZip([{ name: 'word/document.xml', data: wordDoc(body) }]));
    doc('docs/features/softHyphen.docx', '<w:p><w:r><w:t>Wea&#xAD;ther</w:t></w:r></w:p>');
    doc(
      'docs/features/hidden.docx',
      '<w:p><w:r><w:t>Wea</w:t></w:r><w:r><w:rPr><w:vanish/></w:rPr><w:t>zz</w:t></w:r><w:r><w:t>ther</w:t></w:r></w:p>',
    );
    doc(
      'docs/features/field.docx',
      '<w:p><w:r><w:t>Str</w:t></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:t>ess</w:t></w:r></w:p>',
    );
    // Shown text: a run that w:val="false" does not hide.
    doc(
      'docs/features/shown.docx',
      '<w:p><w:r><w:t>Wea</w:t></w:r><w:r><w:rPr><w:vanish w:val="false"/></w:rPr><w:t>zz</w:t></w:r><w:r><w:t>ther</w:t></w:r></w:p>',
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'docs/features/field.docx!/word/document.xml:1',
      'docs/features/hidden.docx!/word/document.xml:1',
      'docs/features/softHyphen.docx!/word/document.xml:1',
      'frontend/public/shy.html:1',
      'frontend/public/shy.html:2',
      'frontend/public/zwsp.html:2',
      'frontend/src/seam.tsx:1',
      'frontend/src/softRef.tsx:1',
      'frontend/src/zw.tsx:1',
    ]);
  });
});

describe('check-no-weather-or-stress: the Seamstress allowance and the Office readings fail closed (Equoria-3vx0w.2 review-1)', () => {
  const wordNs = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const contentTypes = {
    name: '[Content_Types].xml',
    data: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
  };
  const wordDoc = body => `<w:document ${wordNs}><w:body>${body}</w:body></w:document>`;
  const splitRuns = '<w:p><w:r><w:t>Seam</w:t></w:r>\n<w:r><w:t>stress</w:t></w:r></w:p>';
  const docx = (root, rel, body) =>
    writeBytes(root, rel, makeZip([contentTypes, { name: 'word/document.xml', data: wordDoc(body) }]));

  // Round 2 allowed real.docx (clean); round 3 withdraws the allowance, so it is a finding.
  it('flags a split Seamstress in HTML or SVG that names the Office namespace, and in a Word part of a package', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    const zip = (rel, name, data, entries = []) => writeBytes(root, rel, makeZip([...entries, { name, data }]));
    zip(
      'docs/features/inline.zip',
      'index.html',
      '<html data="schemas.openxmlformats.org"><body><p>Seam <b>stress</b></p></body></html>',
    );
    zip(
      'docs/features/paras.zip',
      'index.html',
      '<html data="schemas.openxmlformats.org"><body><p>Seam </p><p>stress</p></body></html>',
    );
    zip(
      'docs/features/art.zip',
      'art.svg',
      `<svg xmlns="http://www.w3.org/2000/svg" ${wordNs}><text>${splitRuns}</text></svg>`,
    );
    // Word markup in a part that is not .xml, outside a package, or rendered by a stylesheet.
    zip('docs/features/page.docx', 'word/page.html', wordDoc(splitRuns), [contentTypes]);
    zip('docs/features/loose.zip', 'word/document.xml', wordDoc(splitRuns));
    zip(
      'docs/features/styled.docx',
      'word/document.xml',
      `<?xml-stylesheet type="text/css" href="s.css"?>${wordDoc(splitRuns)}`,
      [contentTypes],
    );
    // A real Word part: flagged too (round 3).
    docx(root, 'docs/features/real.docx', '<w:p><w:r><w:t>The Seam</w:t></w:r><w:r><w:t>stress sews</w:t></w:r></w:p>');
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'docs/features/art.zip!/art.svg:2',
      'docs/features/inline.zip!/index.html:1',
      'docs/features/loose.zip!/word/document.xml:2',
      'docs/features/page.docx!/word/page.html:2',
      'docs/features/paras.zip!/index.html:1',
      'docs/features/real.docx!/word/document.xml:1',
      'docs/features/styled.docx!/word/document.xml:2',
    ]);
  });

  // Round 2 allowed same.docx (clean); round 3 withdraws the allowance, so it is a finding.
  it('flags Seamstress split by anything between its runs, and split at a plain run boundary too', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    const between = {
      hyphen: '<w:r><w:noBreakHyphen/></w:r>',
      drawing: '<w:r><w:drawing><wp:inline/></w:drawing></w:r>',
      symbol: '<w:r><w:sym w:font="Symbol" w:char="F02D"/></w:r>',
      tab: '<w:r><w:ptab w:relativeTo="margin" w:alignment="center" w:leader="none"/></w:r>',
      footnote: '<w:r><w:footnoteReference w:id="1"/></w:r>',
      comment: '<!-- note -->',
    };
    for (const [key, xml] of Object.entries(between)) {
      docx(
        root,
        `docs/features/${key}.docx`,
        `<w:p><w:r><w:t>Seam</w:t></w:r>${xml}<w:r><w:t>stress</w:t></w:r></w:p>`,
      );
    }
    docx(
      root,
      'docs/features/softHyphen.docx',
      '<w:p><w:r><w:t>Seam</w:t><w:softHyphen/><w:t>stress</w:t></w:r></w:p>',
    );
    // "Seam" hidden by its own formatting leaves "stress" shown.
    docx(
      root,
      'docs/features/hiddenStyle.docx',
      '<w:p><w:r><w:rPr><w:rStyle w:val="Hidden"/></w:rPr><w:t>Seam</w:t></w:r><w:r><w:t>stress</w:t></w:r></w:p>',
    );
    docx(
      root,
      'docs/features/white.docx',
      '<w:p><w:r><w:rPr><w:color w:val="FFFFFF"/></w:rPr><w:t>Seam</w:t></w:r><w:r><w:t>stress</w:t></w:r></w:p>',
    );
    // The same formatting on both runs, a proofing mark and a bookmark between them: flagged too (round 3).
    docx(
      root,
      'docs/features/same.docx',
      '<w:p>\n<w:r><w:rPr><w:i/></w:rPr><w:t>Seam</w:t></w:r>\n<w:proofErr w:type="spellStart"/><w:bookmarkStart w:id="0" w:name="a"/>\n<w:r w:rsidR="00AB12"><w:rPr><w:i/></w:rPr><w:t>stress</w:t></w:r>\n</w:p>',
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual(
      [
        ...[...Object.keys(between), 'softHyphen', 'hiddenStyle', 'white'].map(
          key => `docs/features/${key}.docx!/word/document.xml:1`,
        ),
        'docs/features/same.docx!/word/document.xml:4',
      ].sort(),
    );
  });

  it('allows no character inside Seamstress, invisible or blank', () => {
    const root = makeTree({
      'backend/modules/x/ok.mjs': 'ok\n',
      'docs/features/filler.md': 'Seam\u3164stress\n',
      'docs/features/halfwidth.md': 'Seam\uFFA0stress\n',
      'docs/features/choseong.md': 'Seam\u115Fstress\n',
      'docs/features/softHyphen.md': 'Seam\u00ADstress\n',
      'docs/features/zeroWidth.md': 'Seam\u200Bstress\n',
      'docs/features/plain.md': 'The Seamstress sews.\n',
    });
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'docs/features/choseong.md:1',
      'docs/features/filler.md:1',
      'docs/features/halfwidth.md:1',
      'docs/features/softHyphen.md:1',
      'docs/features/zeroWidth.md:1',
    ]);
  });

  it('searches Word and PowerPoint text both trimmed and with the whitespace a reader may see', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    const zip = (rel, name, data) => writeBytes(root, rel, makeZip([contentTypes, { name, data }]));
    // Trimmed reading: preserve inherited from w:body, and a:t, may be read as joined.
    zip(
      'docs/features/inherited.docx',
      'word/document.xml',
      `<w:document ${wordNs}><w:body xml:space="preserve"><w:p><w:r><w:t>Wea </w:t></w:r><w:r><w:t>ther</w:t></w:r></w:p></w:body></w:document>`,
    );
    zip(
      'docs/features/slide.pptx',
      'ppt/slides/slide1.xml',
      '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:r><a:t>Wea </a:t></a:r><a:r><a:t>ther</a:t></a:r></a:p></p:sld>',
    );
    // Shown reading: the space a reader may see keeps "stress" apart from "Seam",
    // inherited, or after a comment inside the text.
    docx(
      root,
      'docs/features/seamSpace.docx',
      '<w:p xml:space="preserve"><w:r><w:t>Seam </w:t></w:r><w:r><w:t>s</w:t></w:r><w:r><w:t>tress</w:t></w:r></w:p>',
    );
    docx(
      root,
      'docs/features/seamComment.docx',
      '<w:p><w:r><w:t xml:space="preserve">Seam<!-- note --> </w:t></w:r><w:r><w:t>s</w:t></w:r><w:r><w:t>tress</w:t></w:r></w:p>',
    );
    // Clean in both readings: a space Word keeps on the w:t itself.
    docx(
      root,
      'docs/features/tresses.docx',
      '<w:p><w:r><w:t xml:space="preserve">his </w:t></w:r><w:r><w:t>tresses</w:t></w:r></w:p>',
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'docs/features/inherited.docx!/word/document.xml:1',
      'docs/features/seamComment.docx!/word/document.xml:1',
      'docs/features/seamSpace.docx!/word/document.xml:1',
      'docs/features/slide.pptx!/ppt/slides/slide1.xml:1',
    ]);
  });
});
