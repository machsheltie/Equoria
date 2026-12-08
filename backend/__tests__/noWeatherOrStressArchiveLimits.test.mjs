/**
 * Behaviour of scripts/doctrine-checks/check-no-weather-or-stress.mjs on hostile
 * or unusual content (Equoria-3vx0w fix round 1): zip-bomb and nesting limits,
 * linear tag stripping, media-named files that hold text, the secret env-file
 * names, and Office XML runs and character references; and (Equoria-3vx0w.1)
 * small ZIP64 archives and the text in entry headers; and (Equoria-3vx0w.2) an
 * entry limit that counts every directory record before listing, no allowance
 * for a split Seamstress, strict and HTML reference decoding in archived HTML,
 * and a file that cannot be searched reported as a finding. Split from
 * noWeatherOrStressDoctrine.test.mjs to keep each file under the test-size
 * threshold. Plants files in temporary trees outside the repo, removed in
 * afterEach.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it } from '@jest/globals';
import {
  scanWeatherAndStress,
  scanWeatherAndStressDetailed,
} from '../../scripts/doctrine-checks/check-no-weather-or-stress.mjs';
import { makeZip, makeZip64DescriptorZip, withZip64EndRecord } from './helpers/zipFixture.mjs';

const tempRoots = [];

function makeTree(files) {
  const root = mkdtempSync(path.join(tmpdir(), 'equoria-weather-stress-'));
  tempRoots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content);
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

describe('check-no-weather-or-stress: hostile and unusual content', () => {
  it('reports a zip bomb whose directory records share one compressed body, fast and without inflating it', () => {
    // One local entry holding 15 MB of spaces (about 15 KB deflated) and 60
    // directory records that all point at it: 900 MB if each were inflated.
    const body = deflateRawSync(Buffer.alloc(15 * 1024 * 1024, 0x20));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(15 * 1024 * 1024, 22);
    local.writeUInt16LE(5, 26);
    const centrals = [];
    for (let n = 0; n < 60; n++) {
      const nameBuf = Buffer.from(`e${String(n).padStart(3, '0')}.xml`);
      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE(20, 4);
      central.writeUInt16LE(20, 6);
      central.writeUInt16LE(8, 10);
      central.writeUInt32LE(body.length, 20);
      central.writeUInt32LE(15 * 1024 * 1024, 24);
      central.writeUInt16LE(nameBuf.length, 28);
      central.writeUInt32LE(0, 42);
      centrals.push(central, nameBuf);
    }
    const directory = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(60, 8);
    end.writeUInt16LE(60, 10);
    end.writeUInt32LE(directory.length, 12);
    const localPart = Buffer.concat([local, Buffer.from('a.xml'), body]);
    end.writeUInt32LE(localPart.length, 16);
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    writeBytes(root, 'docs/features/bomb.docx', Buffer.concat([localPart, directory, end]));

    const rssBefore = process.memoryUsage().rss;
    const started = Date.now();
    const detail = scanWeatherAndStressDetailed(root);
    const elapsed = Date.now() - started;
    const rssGrowth = process.memoryUsage().rss - rssBefore;

    expect(detail.violations.map(v => `${v.file}:${v.line}`)).toEqual(['docs/features/bomb.docx:0']);
    expect(detail.violations[0].snippet).toContain('overlap');
    expect(elapsed).toBeLessThan(2000);
    expect(rssGrowth).toBeLessThan(200 * 1024 * 1024);
  });

  it('reports an archive past the inflated-size limit of its top-level file, nested archives included', () => {
    const fifteenMb = Buffer.alloc(15 * 1024 * 1024, 0x20);
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    // Five distinct 15 MB entries (75 MB) in one archive, with a mention after them.
    writeBytes(
      root,
      'docs/features/huge.docx',
      makeZip([
        ...[1, 2, 3, 4, 5].map(n => ({ name: `word/part${n}.xml`, data: fifteenMb })),
        { name: 'word/document.xml', data: '<w:t>weather</w:t>' },
      ]),
    );
    // 30 MB in the outer archive and 45 MB in a nested one: neither passes the
    // limit alone, together they do.
    const inner = makeZip([1, 2, 3].map(n => ({ name: `part${n}.xml`, data: fifteenMb })));
    writeBytes(
      root,
      'frontend/public/outer.zip',
      makeZip([
        { name: 'a.xml', data: fifteenMb },
        { name: 'b.xml', data: fifteenMb },
        { name: 'inner.zip', data: inner, stored: true },
      ]),
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(detail.violations.map(v => `${v.file}:${v.line}`).sort()).toEqual([
      'docs/features/huge.docx:0',
      'frontend/public/outer.zip:0',
    ]);
    for (const v of detail.violations) {
      expect(v.snippet).toContain('64 MB inflated limit');
    }
    expect(detail.violations.find(v => v.file === 'frontend/public/outer.zip').snippet).toContain('inner.zip');
  });

  it('reports an archive entry past the per-entry limit and still searches the other entries', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    writeBytes(
      root,
      'docs/features/big.docx',
      makeZip([
        { name: 'word/big.xml', data: Buffer.alloc(16 * 1024 * 1024 + 1, 0x20) },
        { name: 'word/document.xml', data: '<w:t>stress</w:t>' },
      ]),
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(detail.violations.map(v => `${v.file}:${v.line}`).sort()).toEqual([
      'docs/features/big.docx!/word/big.xml:0',
      'docs/features/big.docx!/word/document.xml:1',
    ]);
    expect(detail.violations.find(v => v.line === 0).snippet).toContain('16 MB inflated limit');
  });

  it('reports archives nested more than three levels deep and archives with more than 4096 entries', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    const n1 = makeZip([{ name: 'readme.txt', data: 'stress\n' }]);
    const n2 = makeZip([{ name: 'n1.zip', data: n1, stored: true }]);
    const n3 = makeZip([{ name: 'n2.zip', data: n2, stored: true }]);
    writeBytes(root, 'frontend/public/deep.zip', makeZip([{ name: 'n3.zip', data: n3, stored: true }]));
    // Three levels are searched.
    writeBytes(root, 'frontend/public/shallow.zip', makeZip([{ name: 'n2.zip', data: n2, stored: true }]));
    const many = Array.from({ length: 4097 }, (_, n) => ({ name: `e${n}.txt`, data: 'ok\n', stored: true }));
    many.push({ name: 'last.txt', data: 'weather\n', stored: true });
    writeBytes(root, 'frontend/public/many.zip', makeZip(many));
    writeBytes(root, 'frontend/public/enough.zip', makeZip(many.slice(4000)));
    const detail = scanWeatherAndStressDetailed(root);
    expect(detail.violations.map(v => `${v.file}:${v.line}`).sort()).toEqual([
      'frontend/public/deep.zip!/n3.zip!/n2.zip!/n1.zip:0',
      'frontend/public/enough.zip!/last.txt:1',
      'frontend/public/many.zip:0',
      'frontend/public/shallow.zip!/n2.zip!/n1.zip!/readme.txt:1',
    ]);
    expect(detail.violations.find(v => v.file.startsWith('frontend/public/deep.zip')).snippet).toContain('nested');
    expect(detail.violations.find(v => v.file === 'frontend/public/many.zip').snippet).toContain('4096-entry limit');
  });

  it('strips tags in linear time: a long unclosed < run in Office XML cannot hang the gate', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    // A split word before the run proves the tag-stripping pass ran on this entry.
    const xml = `<w:p><w:r><w:t>Wea</w:t></w:r>\n<w:r><w:t>ther</w:t></w:r></w:p>${'<'.repeat(2_000_000)}`;
    writeBytes(root, 'docs/features/lt.docx', makeZip([{ name: 'word/document.xml', data: xml }]));
    writeBytes(
      root,
      'docs/features/ltClean.docx',
      makeZip([{ name: 'word/document.xml', data: `<w:t>Show day</w:t>${'<a '.repeat(700_000)}` }]),
    );
    const started = Date.now();
    const detail = scanWeatherAndStressDetailed(root);
    const elapsed = Date.now() - started;
    expect(detail.violations.map(v => `${v.file}:${v.line}`)).toEqual(['docs/features/lt.docx!/word/document.xml:1']);
    // The quadratic regex took 45 s for 400 000 characters; linear work on
    // these 4 MB of input takes well under a second.
    expect(elapsed).toBeLessThan(1000);
  });

  it('never skips a media-named file whose bytes are text: UTF-16 named .mp3, ID3 text named .ogg, ftyp text named .png', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    writeBytes(
      root,
      'frontend/public/audio/u16bom.mp3',
      Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('weather\n', 'utf16le')]),
    );
    writeBytes(root, 'frontend/public/audio/id3.ogg', 'ID3 tag says weather\n');
    writeBytes(root, 'frontend/public/images/ftyp.png', '0000ftypisom stress\n');
    // Real media with the same signatures is still skipped.
    writeBytes(
      root,
      'frontend/public/audio/frame.mp3',
      Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64, 0, 0, 0, 0]), Buffer.from('weather')]),
    );
    writeBytes(
      root,
      'frontend/public/audio/tagged.mp3',
      Buffer.concat([Buffer.from('ID3'), Buffer.from([3, 0, 0, 0, 0, 0x21]), Buffer.from('TIT2 weather')]),
    );
    writeBytes(
      root,
      'frontend/public/video/clip.mp4',
      Buffer.concat([
        Buffer.from([0, 0, 0, 0x18]),
        Buffer.from('ftypisom'),
        Buffer.from([0, 0, 2, 0]),
        Buffer.from('stress'),
      ]),
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(detail.violations.map(v => `${v.file}:${v.line}`).sort()).toEqual([
      'frontend/public/audio/id3.ogg:1',
      'frontend/public/audio/u16bom.mp3:0',
      'frontend/public/audio/u16bom.mp3:1',
      'frontend/public/images/ftyp.png:1',
    ]);
  });

  it('searches env.* files of any other type (served env.vtt, env.jsonc, env.vue), skipping only the secret env names and their .bak copies', () => {
    const rels = ['frontend/public/env.vtt', 'frontend/src/a/env.jsonc', 'frontend/src/a/env.vue', 'backend/env.vtt'];
    const root = makeTree({
      ...Object.fromEntries(rels.map(r => [r, 'weather\n'])),
      'backend/env.staging.bak': 'weather\n',
      'frontend/src/env.beta': 'weather\n',
      'frontend/public/.env.local': 'weather\n',
    });
    expect(
      scanWeatherAndStress(root)
        .map(v => v.file)
        .sort(),
    ).toEqual([...rels].sort());
  });

  it('finds words in Office XML split across runs on separate lines, or written as character references', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    const doc = (rel, xml) => writeBytes(root, rel, makeZip([{ name: 'word/document.xml', data: xml }]));
    doc(
      'docs/features/lines.docx',
      '<w:document>\n  <w:body>\n    <w:p>\n      <w:r><w:t>Wea</w:t></w:r>\n      <w:r><w:t>ther</w:t></w:r>\n    </w:p>\n  </w:body>\n</w:document>\n',
    );
    doc('docs/features/crlf.docx', '<w:p><w:r><w:t>Str</w:t></w:r>\r\n<w:r><w:t>ess</w:t></w:r></w:p>');
    doc('docs/features/decimal.docx', '<w:p><w:r><w:t>We&#97;ther</w:t></w:r></w:p>');
    doc('docs/features/hex.docx', '<w:p><w:r><w:t>&#x53;tr&#X65;ss</w:t></w:r></w:p>');
    doc('docs/features/attr.docx', '<w:p><wp:docPr id="1" descr="storm and str&#101;ss"/></w:p>');
    // A named entity is decoded after the tags are removed, so &lt; never opens a tag.
    doc('docs/features/named.docx', '<w:p><w:r><w:t>&lt;Wea</w:t></w:r>\n<w:r><w:t>ther&gt;</w:t></w:r></w:p>');
    // Separate paragraphs are never joined into a false word.
    doc('docs/features/paragraphs.docx', '<w:p><w:r><w:t>Wea</w:t></w:r></w:p>\n<w:p><w:r><w:t>ther</w:t></w:r></w:p>');
    const detail = scanWeatherAndStressDetailed(root);
    expect(detail.violations.map(v => `${v.file}:${v.line}`).sort()).toEqual([
      'docs/features/attr.docx!/word/document.xml:1',
      'docs/features/crlf.docx!/word/document.xml:1',
      'docs/features/decimal.docx!/word/document.xml:1',
      'docs/features/hex.docx!/word/document.xml:1',
      'docs/features/lines.docx!/word/document.xml:1',
      'docs/features/named.docx!/word/document.xml:1',
    ]);
  });
});

describe('check-no-weather-or-stress: small ZIP64 archives and entry headers (Equoria-3vx0w.1)', () => {
  const found = detail => detail.violations.map(v => `${v.file}:${v.line}`).sort();

  it('reads small ZIP64 archives: streaming ZIP64 data descriptors, and a ZIP64 end record before the end record', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    // 24-byte descriptors (signed) and 20-byte ones (unsigned) after each entry.
    writeBytes(
      root,
      'frontend/public/stream64.zip',
      makeZip64DescriptorZip([
        { name: 'a.txt', data: 'ok\n' },
        { name: 'b.txt', data: 'ok\nweather\n' },
        { name: 'c.txt', data: 'ok\n', signed: false },
        { name: 'd.txt', data: 'stress\n', signed: false },
      ]),
    );
    const plain = makeZip([
      { name: 'a.txt', data: 'ok\n' },
      { name: 'w.txt', data: 'weather\n' },
    ]);
    writeBytes(root, 'frontend/public/end64.zip', withZip64EndRecord(plain));
    writeBytes(root, 'frontend/public/saturated64.zip', withZip64EndRecord(plain, { saturate: true }));
    // A ZIP64 end record that disagrees with the end record is still reported.
    writeBytes(root, 'frontend/public/disagree64.zip', withZip64EndRecord(plain, { entriesDelta: 1 }));
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'frontend/public/disagree64.zip:0',
      'frontend/public/end64.zip!/w.txt:1',
      'frontend/public/saturated64.zip!/w.txt:1',
      'frontend/public/stream64.zip!/b.txt:2',
      'frontend/public/stream64.zip!/d.txt:1',
    ]);
    expect(detail.violations.find(v => v.file === 'frontend/public/disagree64.zip').snippet).toContain(
      'zip64 end record',
    );
  });

  it('searches entry names, folder names, per-entry comments, extra fields and local-header names', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    // Info-ZIP Unicode Path extra field (0x7075): version, name CRC, UTF-8 name.
    const unicodePath = name => {
      const text = Buffer.from(name);
      const head = Buffer.alloc(9);
      head.writeUInt16LE(0x7075, 0);
      head.writeUInt16LE(5 + text.length, 2);
      head[4] = 1;
      return Buffer.concat([head, text]);
    };
    const zip = (rel, entry) => writeBytes(root, rel, makeZip([{ data: 'ok\n', ...entry }]));
    zip('frontend/public/name.zip', { name: 'weather/readme.txt' });
    zip('frontend/public/folder.zip', { name: 'stress/', data: '', stored: true });
    zip('frontend/public/comment.zip', { name: 'a.txt', comment: 'packed for a stress test' });
    zip('frontend/public/extra.zip', { name: 'a.txt', extra: unicodePath('weather.txt') });
    zip('frontend/public/local.zip', { name: 'a.txt', localName: 'stress.txt' });
    zip('docs/features/part.docx', { name: 'word/weather.xml', data: '<w:t>Show day</w:t>' });
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'docs/features/part.docx!/word/weather.xml (entry name):1',
      'frontend/public/comment.zip!/a.txt (entry comment):1',
      'frontend/public/extra.zip!/a.txt (extra field):1',
      'frontend/public/folder.zip!/stress/ (entry name):1',
      'frontend/public/local.zip!/a.txt (local header name):1',
      'frontend/public/name.zip!/weather/readme.txt (entry name):1',
    ]);
  });
});

describe('check-no-weather-or-stress: the entry limit counts every directory record (Equoria-3vx0w.2)', () => {
  const found = detail => detail.violations.map(v => `${v.file}:${v.line}`).sort();
  const folders = (count, prefix = 'd') =>
    Array.from({ length: count }, (_, n) => ({ name: `${prefix}${n}/`, data: '', stored: true }));

  it('counts folder entries toward the 4096-entry limit, nested archives included', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    writeBytes(root, 'frontend/public/folders.zip', makeZip(folders(4097)));
    // Two folders in the outer archive and 4095 files in the inner one: 4098 records.
    const inner = makeZip(Array.from({ length: 4095 }, (_, n) => ({ name: `e${n}.txt`, data: 'ok\n', stored: true })));
    writeBytes(
      root,
      'frontend/public/nested.zip',
      makeZip([...folders(2), { name: 'inner.zip', data: inner, stored: true }]),
    );
    // Exactly 4096 records, folders included, are still searched.
    writeBytes(
      root,
      'frontend/public/full.zip',
      makeZip([...folders(4095), { name: 'last.txt', data: 'weather\n', stored: true }]),
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'frontend/public/folders.zip:0',
      'frontend/public/full.zip!/last.txt:1',
      'frontend/public/nested.zip:0',
    ]);
    for (const file of ['frontend/public/folders.zip', 'frontend/public/nested.zip']) {
      expect(detail.violations.find(v => v.file === file).snippet).toContain('4096-entry limit');
    }
  });

  it('checks the entry count of the end record or ZIP64 end record before listing the directory', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    const plain = makeZip([
      { name: 'a.txt', data: 'ok\n' },
      { name: 'w.txt', data: 'weather\n' },
    ]);
    // The ZIP64 end record claims far more entries than the directory holds; the
    // limit is reported from the count alone, before any record is listed.
    writeBytes(
      root,
      'frontend/public/claims5000.zip',
      withZip64EndRecord(plain, { saturate: true, entriesDelta: 4998 }),
    );
    writeBytes(
      root,
      'frontend/public/claimsHuge.zip',
      withZip64EndRecord(plain, { saturate: true, entriesDelta: 2 ** 40 }),
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual(['frontend/public/claims5000.zip:0', 'frontend/public/claimsHuge.zip:0']);
    for (const v of detail.violations) {
      expect(v.snippet).toContain('4096-entry limit');
    }
  });
});

describe('check-no-weather-or-stress: no split Seamstress allowance, and a file that cannot be searched is reported (Equoria-3vx0w.2 review-2)', () => {
  const found = detail => detail.violations.map(v => `${v.file}:${v.line}`).sort();
  const contentTypes = {
    name: '[Content_Types].xml',
    data: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
  };
  const wordDoc = body =>
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    `xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>\n${body}</w:body></w:document>`;

  it('flags stress that a comment, a processing instruction or escaped tags in an attribute pair with a Seam the reader never sees', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    const docx = (rel, body) =>
      writeBytes(root, rel, makeZip([contentTypes, { name: 'word/document.xml', data: wordDoc(body) }]));
    // Word ignores the comment and the instruction and shows "stress" alone.
    docx('docs/features/comment.docx', '<w:p><w:r><!--<w:r><w:t>Seam</w:t></w:r><w:r --><w:t>stress</w:t></w:r></w:p>');
    docx(
      'docs/features/instruction.docx',
      '<w:p><w:r><?x <w:r><w:t>Seam</w:t></w:r><w:r ?><w:t>stress</w:t></w:r></w:p>',
    );
    // Alt text reads <w:r><w:t>Seam</w:t></w:r><w:r><w:t>stress: "stress" stands apart.
    docx(
      'docs/features/altText.docx',
      '<w:p><w:r><w:drawing><wp:inline><wp:docPr id="1" name="p" descr="&lt;w:r&gt;&lt;w:t&gt;Seam&lt;/w:t&gt;&lt;/w:r&gt;&lt;w:r&gt;&lt;w:t&gt;s&#116;ress"/></wp:inline></w:drawing></w:r></w:p>',
    );
    // A real Seamstress split across runs is flagged, as base always did.
    docx('docs/features/split.docx', '<w:p><w:r><w:t>The Seam</w:t></w:r><w:r><w:t>stress sews</w:t></w:r></w:p>');
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'docs/features/altText.docx!/word/document.xml:2',
      'docs/features/comment.docx!/word/document.xml:2',
      'docs/features/instruction.docx!/word/document.xml:2',
      'docs/features/split.docx!/word/document.xml:2',
    ]);
  });

  it('searches a Word part with one huge w:rPr, and reports a file it cannot read while the rest of the scan still reports', () => {
    const root = makeTree({
      'backend/modules/x/ok.mjs': 'ok\n',
      'backend/modules/x/bad.mjs': '// weather\n',
      // A required file that is a folder cannot be read.
      'frontend/index.html/inner.txt': 'ok\n',
    });
    // One 16 MB entry: a single run whose w:rPr holds 2.7 million w:b children.
    writeBytes(
      root,
      'docs/features/bold.docx',
      makeZip([
        contentTypes,
        {
          name: 'word/document.xml',
          data: wordDoc(`<w:p><w:r><w:rPr>${'<w:b/>'.repeat(2700000)}</w:rPr><w:t>calm</w:t></w:r></w:p>`),
        },
      ]),
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual(['backend/modules/x/bad.mjs:1', 'frontend/index.html:0']);
    expect(detail.violations.find(v => v.file === 'frontend/index.html').snippet).toMatch(
      /could not be searched.*EISDIR/,
    );
  });

  it('decodes references in archived HTML both strictly, as the base check did, and as HTML does', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    // Strictly, &#83eam is no reference, so "stress" follows a digit, not "Seam".
    writeBytes(
      root,
      'frontend/public/alt.zip',
      makeZip([{ name: 'index.html', data: '<p><img alt="&#83eam&#115;tress"></p>\n' }]),
    );
    // As HTML reads it: We&#97ther is Weather.
    writeBytes(root, 'frontend/public/loose.zip', makeZip([{ name: 'index.html', data: '<p>We&#97ther</p>\n' }]));
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual(['frontend/public/alt.zip!/index.html:1', 'frontend/public/loose.zip!/index.html:1']);
  });
});
