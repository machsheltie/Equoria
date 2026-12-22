/**
 * Reads the transparency of a WebP file, so a test can see which part of a
 * cut-out is horse. Node has no WebP reader; this one handles only what our
 * cut-outs use: a losslessly packed `ALPH` part of the 256-value kind. Anything
 * else throws, it never guesses. Format: RFC 9649, sections 2.7.1.2 and 3.
 */
export interface AlphaPicture {
  width: number;
  height: number;
  /** One byte per pixel, row by row: 0 is clear, 255 is solid. */
  alpha: Uint8Array;
}

const lengthOrder = [17, 18, 0, 1, 2, 3, 4, 5, 16, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

/** The 120 short distances: high half is rows up, low half is 8 minus columns left. */
const nearDistances = Buffer.from(
  '1807171928062729161a262a380537391' +
    '51b363a252b480447491' +
    '41c353b464a242c58454b343c03575913' +
    '1d565a232d444c555b333d68026769121' +
    'e666a222e545c434d656b323e78017779' +
    '535d111f646c424e767a212f757b313f6' +
    '36d525e00747c414f1020626e30737d51' +
    '5f40727e616f50717f6070',
  'hex'
);

type PrefixCode = { counts: Uint16Array; symbols: number[] };

class LosslessReader {
  private at = 0;
  constructor(private readonly bytes: Uint8Array) {}

  private bits(count: number): number {
    let value = 0;
    for (let i = 0; i < count; i++, this.at++) {
      value |= ((this.bytes[this.at >> 3] >> (this.at & 7)) & 1) << i;
    }
    return value;
  }

  private symbol({ counts, symbols }: PrefixCode): number {
    if (symbols.length === 1) return symbols[0];
    let code = 0;
    let first = 0;
    let index = 0;
    for (let length = 1; length < 16; length++) {
      code |= this.bits(1);
      if (code - first < counts[length]) return symbols[index + code - first];
      index += counts[length];
      first = (first + counts[length]) << 1;
      code <<= 1;
    }
    throw new Error('Damaged WebP transparency: no such code');
  }

  private static codeFrom(lengths: ArrayLike<number>): PrefixCode {
    const counts = new Uint16Array(16);
    const symbols: number[] = [];
    for (let length = 1; length < 16; length++) {
      for (let s = 0; s < lengths.length; s++) {
        if (lengths[s] === length) {
          symbols.push(s);
          counts[length]++;
        }
      }
    }
    return { counts, symbols };
  }

  private readCode(alphabet: number): PrefixCode {
    const lengths = new Uint8Array(alphabet);
    if (this.bits(1)) {
      const two = this.bits(1);
      lengths[this.bits(this.bits(1) ? 8 : 1)] = 1;
      if (two) lengths[this.bits(8)] = 1;
      return LosslessReader.codeFrom(lengths);
    }
    const lengthLengths = new Uint8Array(19);
    const given = 4 + this.bits(4);
    for (let i = 0; i < given; i++) lengthLengths[lengthOrder[i]] = this.bits(3);
    const lengthCode = LosslessReader.codeFrom(lengthLengths);
    let left = this.bits(1) ? 2 + this.bits(2 + 2 * this.bits(3)) : alphabet;
    let previous = 8;
    for (let s = 0; s < alphabet && left > 0; left--) {
      const length = this.symbol(lengthCode);
      if (length < 16) {
        lengths[s++] = length;
        if (length) previous = length;
      } else if (length === 16) {
        for (let n = 3 + this.bits(2); n > 0; n--) lengths[s++] = previous;
      } else {
        s += length === 17 ? 3 + this.bits(3) : 11 + this.bits(7);
      }
    }
    return LosslessReader.codeFrom(lengths);
  }

  private amount(code: number): number {
    if (code < 4) return code + 1;
    const extra = (code - 2) >> 1;
    return ((2 + (code & 1)) << extra) + this.bits(extra) + 1;
  }

  private pixels(width: number, height: number, isMain: boolean): Uint32Array {
    const cacheBits = this.bits(1) ? this.bits(4) : 0;
    const cache = new Uint32Array(cacheBits ? 1 << cacheBits : 0);
    let blockBits = 0;
    let blocks: Uint32Array | null = null;
    if (isMain && this.bits(1)) {
      blockBits = this.bits(3) + 2;
      const size = 1 << blockBits;
      blocks = this.pixels(Math.ceil(width / size), Math.ceil(height / size), false);
    }
    const blocksWide = Math.ceil(width / (1 << blockBits));
    const groupOf = (block: number) => (blocks ? (blocks[block] >>> 8) & 0xffff : 0);
    const groupCount = blocks ? blocks.reduce((max, _, i) => Math.max(max, groupOf(i)), 0) + 1 : 1;
    const groups = Array.from({ length: groupCount }, () =>
      [280 + cache.length, 256, 256, 256, 40].map((alphabet) => this.readCode(alphabet))
    );

    const out = new Uint32Array(width * height);
    const remember = (from: number, to: number) => {
      if (!cacheBits) return;
      for (let i = from; i < to; i++)
        cache[Math.imul(0x1e35a7bd, out[i]) >>> (32 - cacheBits)] = out[i];
    };
    for (let i = 0; i < out.length; ) {
      const block = blocks
        ? (Math.floor(i / width) >> blockBits) * blocksWide + ((i % width) >> blockBits)
        : 0;
      const [green, red, blue, opacity, distance] = groups[groupOf(block)];
      const code = this.symbol(green);
      if (code < 256) {
        const r = this.symbol(red);
        const b = this.symbol(blue);
        out[i] = (this.symbol(opacity) << 24) | (r << 16) | (code << 8) | b;
        remember(i, ++i);
      } else if (code < 280) {
        const length = this.amount(code - 256);
        const packed = this.amount(this.symbol(distance));
        const near = nearDistances[packed - 1];
        const back =
          packed > 120 ? packed - 120 : Math.max(1, (near >> 4) * width + 8 - (near & 15));
        const end = Math.min(i + length, out.length);
        if (back > i) throw new Error('Damaged WebP transparency: copies from before the start');
        for (let to = i; to < end; to++) out[to] = out[to - back];
        remember(i, end);
        i = end;
      } else {
        out[i] = cache[code - 280];
        remember(i, ++i);
      }
    }
    return out;
  }

  /** The green channel, which is where the transparency values are kept. */
  values(width: number, height: number): Uint8Array {
    let table: Uint8Array | null = null;
    let packing = 0;
    while (this.bits(1)) {
      if (this.bits(2) !== 3 || table) throw new Error('WebP transparency uses an unknown packing');
      const size = this.bits(8) + 1;
      let value = 0;
      table = Uint8Array.from(
        this.pixels(size, 1, false),
        (p) => (value = (value + (p >>> 8)) & 255)
      );
      packing = size <= 2 ? 3 : size <= 4 ? 2 : size <= 16 ? 1 : 0;
    }
    const packedWidth = Math.ceil(width / (1 << packing));
    const packed = this.pixels(packedWidth, height, true);
    const valueBits = 8 >> packing;
    const out = new Uint8Array(width * height);
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i++) {
        const pixel = (packed[y * packedWidth + (x >> packing)] >>> 8) & 255;
        const index = (pixel >> ((x & ((1 << packing) - 1)) * valueBits)) & ((1 << valueBits) - 1);
        out[i] = table ? (table[index] ?? 0) : index;
      }
    }
    return out;
  }
}

export function readWebpAlpha(file: Buffer): AlphaPicture {
  if (file.toString('latin1', 0, 4) !== 'RIFF' || file.toString('latin1', 12, 16) !== 'VP8X') {
    throw new Error('Not a WebP file with transparency');
  }
  const width = file.readUIntLE(24, 3) + 1;
  const height = file.readUIntLE(27, 3) + 1;
  for (let at = 12; at + 8 <= file.length; ) {
    const size = file.readUInt32LE(at + 4);
    if (file.toString('latin1', at, at + 4) === 'ALPH') {
      const settings = file[at + 8];
      if ((settings & 3) !== 1) throw new Error('WebP transparency is not losslessly packed');
      const alpha = new LosslessReader(file.subarray(at + 9, at + 8 + size)).values(width, height);
      const filter = (settings >> 2) & 3;
      for (let i = 1; filter && i < alpha.length; i++) {
        const x = i % width;
        const left = x ? alpha[i - 1] : alpha[i - width];
        const up = i >= width ? alpha[i - width] : left;
        const corner = x && i >= width ? alpha[i - width - 1] : up;
        const guess =
          !x || i < width
            ? x
              ? left
              : up
            : filter === 1
              ? left
              : filter === 2
                ? up
                : Math.min(255, Math.max(0, left + up - corner));
        alpha[i] = (alpha[i] + guess) & 255;
      }
      return { width, height, alpha };
    }
    at += 8 + size + (size & 1);
  }
  throw new Error('WebP file has no transparency part');
}
