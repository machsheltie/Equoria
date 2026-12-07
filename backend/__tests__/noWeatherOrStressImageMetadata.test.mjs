/**
 * Behaviour of scripts/doctrine-checks/check-no-weather-or-stress.mjs on text
 * metadata inside real images (Equoria-3vx0w.1 m6). AI art tools write their
 * prompts into image metadata, and the owner's ruling is "no weather or stress
 * references in game at all". Searched: PNG text and other ancillary chunks
 * (tEXt, zTXt, iTXt, eXIf, private chunks), JPEG APPn (EXIF, XMP) and COM
 * segments, WebP metadata chunks, and images inside archives. Pixel data is
 * never read as text. Compressed metadata is inflated within limits that are
 * reported when hit. Crafted images are planted in temporary trees outside the
 * repo, removed in afterEach.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterEach, describe, expect, it } from '@jest/globals';
import { scanWeatherAndStressDetailed } from '../../scripts/doctrine-checks/check-no-weather-or-stress.mjs';
import { makeZip } from './helpers/zipFixture.mjs';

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

const found = detail => detail.violations.map(v => `${v.file}:${v.line}`).sort();
const latin1 = text => Buffer.from(text, 'latin1');

// PNG: signature, then chunks of length, type, data and CRC (left at 0; the
// check reads the structure, not the checksums).
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([length, latin1(type), data, Buffer.alloc(4)]);
}
// A 1 x 1 image with `chunks` between IHDR and IDAT. Its pixel data holds the
// bytes "weather", which must never be read as text.
function png(...chunks) {
  return Buffer.concat([
    pngSignature,
    pngChunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0])),
    ...chunks,
    pngChunk('IDAT', Buffer.concat([Buffer.from([0x78, 0x01, 0, 0]), latin1('weather')])),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// EXIF: a little-endian TIFF header and one IFD entry whose value follows it.
function tiff(tag, type, value) {
  const head = Buffer.alloc(26);
  head.write('II', 0, 'latin1');
  head.writeUInt16LE(42, 2);
  head.writeUInt32LE(8, 4);
  head.writeUInt16LE(1, 8);
  head.writeUInt16LE(tag, 10);
  head.writeUInt16LE(type, 12);
  head.writeUInt32LE(value.length, 14);
  head.writeUInt32LE(26, 18);
  return Buffer.concat([head, value]);
}
// ImageDescription (ASCII) and XPComment (UTF-16LE, as Windows writes it).
const exifDescription = text => tiff(0x010e, 2, latin1(`${text}\0`));
const exifXpComment = text => tiff(0x9c9c, 1, Buffer.from(`${text}\0`, 'utf16le'));
const xmp = text => `<x:xmpmeta xmlns:x="adobe:ns:meta/"><dc:description>${text}</dc:description></x:xmpmeta>`;

// JPEG: segments of marker and big-endian length.
function jpegSegment(marker, payload) {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, Buffer.from(payload)]);
}
// A baseline JPEG with `before` segments ahead of the scan and `after` segments
// behind it. Its entropy-coded data holds "stress" between stuffed 0xFF00 bytes
// and a restart marker, and must never be read as text.
function jpeg(before, after = []) {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    jpegSegment(0xe0, latin1('JFIF\0\x01\x01\0\0\x01\0\x01\0\0')),
    ...before,
    jpegSegment(0xdb, Buffer.alloc(65, 1)),
    jpegSegment(0xc0, Buffer.from([8, 0, 1, 0, 1, 1, 1, 0x11, 0])),
    jpegSegment(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])),
    Buffer.from([0x12, 0xff, 0x00, 0x34]),
    latin1('stress'),
    Buffer.from([0xff, 0xd0, 0x01, 0x02, 0xff, 0x00]),
    ...after,
    Buffer.from([0xff, 0xd9]),
  ]);
}

// WebP: a RIFF container of chunks (id, little-endian size, data, pad byte).
function riffChunk(id, data) {
  const head = Buffer.alloc(8);
  head.write(id, 0, 'latin1');
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, Buffer.from(data), Buffer.alloc(data.length & 1)]);
}
// A WebP with `chunks` after its VP8 image data, which holds the bytes
// "weather" and must never be read as text.
function webp(...chunks) {
  const body = Buffer.concat([
    latin1('WEBP'),
    riffChunk('VP8X', Buffer.alloc(10)),
    riffChunk('VP8 ', Buffer.concat([Buffer.from([0x30, 0x01, 0, 0x9d, 0x01, 0x2a]), latin1('weather')])),
    ...chunks,
  ]);
  const head = Buffer.alloc(8);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

describe('check-no-weather-or-stress: text metadata in images (Equoria-3vx0w.1)', () => {
  it('searches PNG text chunks (tEXt, zTXt, iTXt plain and compressed), eXIf and private ancillary chunks, never the pixel data', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    const images = {
      text: png(pngChunk('tEXt', latin1('Comment\0stormy weather on the hill'))),
      ztxt: png(pngChunk('zTXt', Buffer.concat([latin1('Description\0\0'), deflateSync('a foal under stress')]))),
      itxt: png(
        pngChunk('iTXt', Buffer.concat([latin1('XML:com.adobe.xmp\0\0\0\0\0'), Buffer.from(xmp('fair weather'))])),
      ),
      itxtZ: png(
        pngChunk(
          'iTXt',
          Buffer.concat([latin1('Description\0\x01\0en\0Prompt\0'), deflateSync('stress-free foal, golden light')]),
        ),
      ),
      exif: png(pngChunk('eXIf', exifXpComment('stormy weather'))),
      // A C2PA manifest store, as Firefly writes it.
      manifest: png(pngChunk('caBX', Buffer.from('{"prompt":"horse in the weather"}'))),
      clean: png(pngChunk('tEXt', latin1('Software\0PixelLab')), pngChunk('pHYs', Buffer.alloc(9, 1))),
    };
    for (const [name, bytes] of Object.entries(images)) {
      writeBytes(root, `frontend/public/images/${name}.png`, bytes);
    }
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'frontend/public/images/exif.png!/(PNG eXIf chunk):1',
      'frontend/public/images/itxt.png!/(PNG iTXt chunk):1',
      'frontend/public/images/itxtZ.png!/(PNG iTXt chunk, inflated):1',
      'frontend/public/images/manifest.png!/(PNG caBX chunk):1',
      'frontend/public/images/text.png!/(PNG tEXt chunk):1',
      'frontend/public/images/ztxt.png!/(PNG zTXt chunk, inflated):1',
    ]);
  });

  it('searches JPEG COM and APPn segments (EXIF ASCII and UTF-16 text, XMP), also after the scan, never the entropy-coded data', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    const exifSegment = data => jpegSegment(0xe1, Buffer.concat([latin1('Exif\0\0'), data]));
    const images = {
      comment: jpeg([jpegSegment(0xfe, latin1('weather report'))]),
      description: jpeg([exifSegment(exifDescription('Horse under stress!!!'))]),
      xpComment: jpeg([exifSegment(exifXpComment('stormy weather'))]),
      xmp: jpeg([jpegSegment(0xe1, Buffer.from(`http://ns.adobe.com/xap/1.0/\0${xmp('stress-free foal')}`))]),
      lateComment: jpeg([], [jpegSegment(0xfe, latin1('weather'))]),
      clean: jpeg([jpegSegment(0xfe, latin1('made with care'))]),
    };
    for (const [name, bytes] of Object.entries(images)) {
      writeBytes(root, `frontend/public/images/${name}.jpg`, bytes);
    }
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'frontend/public/images/comment.jpg!/(JPEG COM segment):1',
      'frontend/public/images/description.jpg!/(JPEG APP1 segment):1',
      'frontend/public/images/lateComment.jpg!/(JPEG COM segment):1',
      'frontend/public/images/xmp.jpg!/(JPEG APP1 segment):1',
      'frontend/public/images/xpComment.jpg!/(JPEG APP1 segment):1',
    ]);
  });

  it('searches WebP EXIF and XMP chunks and images inside archives', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    writeBytes(root, 'frontend/public/images/exif.webp', webp(riffChunk('EXIF', exifDescription('stress'))));
    writeBytes(root, 'frontend/public/images/xmp.webp', webp(riffChunk('XMP ', Buffer.from(xmp('weather')))));
    writeBytes(root, 'frontend/public/images/clean.webp', webp(riffChunk('XMP ', Buffer.from(xmp('a bay mare')))));
    writeBytes(
      root,
      'docs/features/art.docx',
      makeZip([
        { name: 'word/document.xml', data: '<w:t>Show day</w:t>' },
        { name: 'word/media/image1.png', data: png(pngChunk('tEXt', latin1('Comment\0weather'))), stored: true },
      ]),
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'docs/features/art.docx!/word/media/image1.png!/(PNG tEXt chunk):1',
      'frontend/public/images/exif.webp!/(WebP EXIF chunk):1',
      'frontend/public/images/xmp.webp!/(WebP XMP chunk):1',
    ]);
  });

  it('reports compressed metadata it cannot read: past the 16 MB chunk limit, the 64 MB file limit or 4096 chunks, or corrupt', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    const zTxt = text => pngChunk('zTXt', Buffer.concat([latin1('Comment\0\0'), deflateSync(text)]));
    // Over the per-chunk limit: reported, and the chunks after it are still searched.
    writeBytes(
      root,
      'frontend/public/images/big.png',
      png(zTxt(Buffer.alloc(16 * 1024 * 1024 + 1, 0x20)), pngChunk('tEXt', latin1('Comment\0weather'))),
    );
    const fifteenMb = zTxt(Buffer.alloc(15 * 1024 * 1024, 0x20));
    writeBytes(root, 'frontend/public/images/huge.png', png(...[1, 2, 3, 4, 5].map(() => fifteenMb)));
    const small = zTxt('ok');
    writeBytes(root, 'frontend/public/images/many.png', png(...Array.from({ length: 4097 }, () => small)));
    writeBytes(
      root,
      'frontend/public/images/corrupt.png',
      png(pngChunk('zTXt', Buffer.concat([latin1('Comment\0\0'), Buffer.from([1, 2, 3, 4, 5, 6])]))),
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'frontend/public/images/big.png!/(PNG tEXt chunk):1',
      'frontend/public/images/big.png!/(PNG zTXt chunk):0',
      'frontend/public/images/corrupt.png!/(PNG zTXt chunk):0',
      'frontend/public/images/huge.png:0',
      'frontend/public/images/many.png:0',
    ]);
    const snippet = file => detail.violations.find(v => v.file === file).snippet;
    expect(snippet('frontend/public/images/big.png!/(PNG zTXt chunk)')).toContain('16 MB inflated limit');
    expect(snippet('frontend/public/images/corrupt.png!/(PNG zTXt chunk)')).toContain('could not be read');
    expect(snippet('frontend/public/images/huge.png')).toContain('64 MB inflated limit');
    expect(snippet('frontend/public/images/many.png')).toContain('4096');
  });
});
