/**
 * Zip fixtures for the no-weather/stress doctrine tests (Equoria-3vx0w): builds
 * .zip/.docx containers in memory so a test can plant text inside an archive.
 */
import { deflateRawSync } from 'node:zlib';

// A minimal zip (the container of .docx/.xlsx files): local headers, central
// directory and end record. Entries are deflated unless `stored` is set. CRCs
// are left at 0; the check reads the structure, not the checksums. An entry
// may carry a directory-record `comment`, an `extra` field (written in both
// headers), and a `localName` that differs from the directory record's name.
export function makeZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const {
    name,
    data,
    stored = false,
    comment = '',
    extra = Buffer.alloc(0),
    localName = name,
  } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const localNameBuf = Buffer.from(localName, 'utf8');
    const commentBuf = Buffer.from(comment, 'utf8');
    const raw = Buffer.from(data);
    const body = stored ? raw : deflateRawSync(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(localNameBuf.length, 26);
    local.writeUInt16LE(extra.length, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(stored ? 0 : 8, 10);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(extra.length, 30);
    central.writeUInt16LE(commentBuf.length, 32);
    central.writeUInt32LE(offset, 42);
    locals.push(local, localNameBuf, extra, body);
    centrals.push(central, nameBuf, extra, commentBuf);
    offset += local.length + localNameBuf.length + extra.length + body.length;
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

// A zip as a streaming ZIP64 writer makes it (Python zipfile writing to an
// unseekable stream with force_zip64=True): flag bit 3, a ZIP64 extra field in
// each local header, and a ZIP64 data descriptor after the data (CRC and 8-byte
// sizes: 24 bytes with the optional signature, 20 without).
export function makeZip64DescriptorZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data, signed = true } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const raw = Buffer.from(data);
    const body = deflateRawSync(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(45, 4);
    local.writeUInt16LE(8, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(20, 28);
    const zip64Extra = Buffer.alloc(20);
    zip64Extra.writeUInt16LE(0x0001, 0);
    zip64Extra.writeUInt16LE(16, 2);
    const descriptor = Buffer.alloc(signed ? 24 : 20);
    const at = signed ? 4 : 0;
    if (signed) {
      descriptor.writeUInt32LE(0x08074b50, 0);
    }
    descriptor.writeBigUInt64LE(BigInt(body.length), at + 4);
    descriptor.writeBigUInt64LE(BigInt(raw.length), at + 12);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(45, 4);
    central.writeUInt16LE(45, 6);
    central.writeUInt16LE(8, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, zip64Extra, body, descriptor);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + zip64Extra.length + body.length + descriptor.length;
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

// Inserts a ZIP64 end record and its locator between a makeZip archive's
// central directory and its end record. With `saturate`, the end record's
// count, size and offset fields say "see the ZIP64 record" (0xFFFF and
// 0xFFFFFFFF); `entriesDelta` makes the ZIP64 record's entry counts disagree.
export function withZip64EndRecord(zip, { saturate = false, entriesDelta = 0 } = {}) {
  const endAt = zip.length - 22;
  const end = Buffer.from(zip.subarray(endAt));
  const count = BigInt(end.readUInt16LE(10) + entriesDelta);
  const record = Buffer.alloc(56);
  record.writeUInt32LE(0x06064b50, 0);
  record.writeBigUInt64LE(44n, 4);
  record.writeUInt16LE(45, 12);
  record.writeUInt16LE(45, 14);
  record.writeBigUInt64LE(count, 24);
  record.writeBigUInt64LE(count, 32);
  record.writeBigUInt64LE(BigInt(end.readUInt32LE(12)), 40);
  record.writeBigUInt64LE(BigInt(end.readUInt32LE(16)), 48);
  const locator = Buffer.alloc(20);
  locator.writeUInt32LE(0x07064b50, 0);
  locator.writeBigUInt64LE(BigInt(endAt), 8);
  locator.writeUInt32LE(1, 16);
  if (saturate) {
    end.writeUInt16LE(0xffff, 8);
    end.writeUInt16LE(0xffff, 10);
    end.writeUInt32LE(0xffffffff, 12);
    end.writeUInt32LE(0xffffffff, 16);
  }
  return Buffer.concat([zip.subarray(0, endAt), record, locator, end]);
}
