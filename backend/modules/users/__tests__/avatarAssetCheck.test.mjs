/**
 * Equoria-e31ko.1 (slice 2): the avatar asset doctrine check
 * (scripts/doctrine-checks/check-avatar-assets.mjs, design draft A-15) fires on one
 * planted violation per rule, passes a clean tree, and passes on the real repository.
 * Real files in a temporary folder; no mocks.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkAvatarAssets } from '../../../../scripts/doctrine-checks/check-avatar-assets.mjs';
import { avatarCatalog } from '../rules/avatarCatalog.mjs';
import { avatarAssetManifest, avatarTierFormats, avatarTierSizes } from '../rules/avatarAssetManifest.mjs';
import { avatarTestCatalog } from './fixtures/avatarTestCatalog.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const sizes = avatarTierSizes;
const closedCatalog = { ...avatarTestCatalog, ready: false };

function png({ width, height, depth = 8, colorType = 6 }) {
  const buffer = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0);
  buffer.writeUInt32BE(13, 8);
  buffer.write('IHDR', 12, 'ascii');
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  buffer[24] = depth;
  buffer[25] = colorType;
  return buffer;
}

// An APNG is a PNG with an acTL chunk before its first IDAT (crc bytes are not read).
function apng(base) {
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'ascii');
    data.copy(out, 8);
    return out;
  };
  const control = Buffer.alloc(8);
  control.writeUInt32BE(2, 0);
  return Buffer.concat([base.subarray(0, 33), chunk('acTL', control), chunk('IDAT', Buffer.alloc(0))]);
}

function webpExtended({ width, height, flags }) {
  const buffer = Buffer.alloc(40);
  buffer.write('RIFF', 0, 'ascii');
  buffer.write('WEBP', 8, 'ascii');
  buffer.write('VP8X', 12, 'ascii');
  buffer[20] = flags;
  buffer.writeUIntLE(width - 1, 24, 3);
  buffer.writeUIntLE(height - 1, 27, 3);
  return buffer;
}

let root;
let assetRoot;
let backendRoot;

const run = (overrides = {}) => {
  const catalog = overrides.catalog ?? closedCatalog;
  const formats = overrides.formats ?? avatarTierFormats;
  return checkAvatarAssets({
    catalog,
    manifest: overrides.manifest ?? avatarAssetManifest(catalog, formats),
    formats,
    sizes,
    assetRoot,
    backendRoot,
  });
};

function land(row, tier, content, format = avatarTierFormats[tier]) {
  const dir = path.join(assetRoot, tier);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${row.fileId}.${format}`), content);
}

const goodPng = tier => png(sizes[tier]);

function landEverythingReleased() {
  for (const row of avatarAssetManifest(closedCatalog)) {
    if (row.released) {
      for (const tier of row.tiers) {
        land(row, tier, goodPng(tier));
      }
    }
  }
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'equoria-avatar-assets-'));
  assetRoot = path.join(root, 'avatar');
  backendRoot = path.join(root, 'backend');
  fs.mkdirSync(assetRoot, { recursive: true });
  fs.mkdirSync(backendRoot, { recursive: true });
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('check-avatar-assets', () => {
  it('passes a tree where every released layer has exactly its declared tiers', () => {
    landEverythingReleased();
    expect(run()).toEqual([]);
  });

  it('fails when a released layer lacks a file in a declared tier', () => {
    landEverythingReleased();
    const row = avatarAssetManifest(closedCatalog).find(entry => entry.released);
    fs.rmSync(path.join(assetRoot, row.tiers[0], `${row.fileId}.png`));
    expect(run().join('\n')).toContain(`released layer ${row.fileId} has no ${row.tiers[0]} file`);
  });

  it('fails on a file in a tier the layer does not declare (a portrait file for a boot)', () => {
    landEverythingReleased();
    const bodyOnly = avatarAssetManifest(closedCatalog).find(
      entry => entry.released && !entry.tiers.includes('portrait'),
    );
    land(bodyOnly, 'portrait', goodPng('portrait'));
    expect(run().join('\n')).toContain('is not in the manifest for that tier');
  });

  it('fails on a file the manifest does not know', () => {
    landEverythingReleased();
    land({ fileId: 'lnosuchlayer' }, 'mid', goodPng('mid'));
    expect(run().join('\n')).toContain('mid/lnosuchlayer.png is not in the manifest');
  });

  it('fails on a stray folder that is not a tier', () => {
    fs.mkdirSync(path.join(assetRoot, 'huge'));
    expect(run().join('\n')).toContain('huge is not a tier folder');
  });

  it('fails when the bytes are not the declared format', () => {
    landEverythingReleased();
    const row = avatarAssetManifest(closedCatalog).find(entry => entry.released);
    land(row, row.tiers[0], Buffer.from('not an image at all, just plain text bytes'));
    expect(run().join('\n')).toContain('magic bytes disagree');
  });

  it('fails on a PNG with no alpha', () => {
    landEverythingReleased();
    const row = avatarAssetManifest(closedCatalog).find(entry => entry.released);
    land(row, 'mid', png({ ...sizes.mid, colorType: 2 }));
    expect(run().join('\n')).toContain('has no alpha');
  });

  it('fails on the wrong pixel size for the tier', () => {
    landEverythingReleased();
    const row = avatarAssetManifest(closedCatalog).find(entry => entry.released);
    land(row, 'mid', png({ width: 100, height: 100 }));
    expect(run().join('\n')).toContain('the mid tier is 512x768');
  });

  it('fails on an animated WebP and accepts a still WebP with alpha', () => {
    const formats = { full: 'webp', mid: 'webp', portrait: 'webp' };
    const manifest = avatarAssetManifest(closedCatalog, formats);
    const rows = manifest.filter(entry => entry.released);
    for (const row of rows) {
      for (const tier of row.tiers) {
        land(row, tier, webpExtended({ ...sizes[tier], flags: 0x10 }), 'webp');
      }
    }
    expect(run({ formats, manifest })).toEqual([]);
    land(rows[0], rows[0].tiers[0], webpExtended({ ...sizes[rows[0].tiers[0]], flags: 0x12 }), 'webp');
    expect(run({ formats, manifest }).join('\n')).toContain('is animated');
  });

  it('fails an animated PNG (acTL before IDAT) and accepts the same PNG without it', () => {
    landEverythingReleased();
    const row = avatarAssetManifest(closedCatalog).find(entry => entry.released);
    const still = png({ ...sizes.mid });
    land(row, 'mid', still);
    expect(run().join('\n')).not.toContain('is animated');
    land(row, 'mid', apng(still));
    expect(run().join('\n')).toContain('is animated');
  });

  it('fails when two layers share a file id', () => {
    landEverythingReleased();
    const manifest = avatarAssetManifest(closedCatalog);
    manifest.push({ ...manifest[0] });
    expect(run({ manifest }).join('\n')).toContain(`file id reused: ${manifest[0].fileId}`);
  });

  it('fails when the catalog is ready but a starter layer is not released', () => {
    const text = run({ catalog: avatarTestCatalog }).join('\n');
    expect(text).toContain('catalog is ready but');
  });

  it('fails when a production backend file imports the test catalog fixture, but not a test file', () => {
    fs.mkdirSync(path.join(backendRoot, '__tests__'));
    fs.writeFileSync(path.join(backendRoot, '__tests__', 'ok.mjs'), "import './avatarTestCatalog.mjs';\n");
    fs.writeFileSync(path.join(backendRoot, 'ok.test.mjs'), "import './avatarTestCatalog.mjs';\n");
    expect(run().join('\n')).not.toContain('test catalog');
    fs.writeFileSync(path.join(backendRoot, 'service.mjs'), "import './avatarTestCatalog.mjs';\n");
    expect(run().join('\n')).toContain('production file imports the avatar test catalog: service.mjs');
  });
});

describe('the real repository', () => {
  it('has no avatar asset violation: nothing released, nothing landed, no fixture import', () => {
    const violations = checkAvatarAssets({
      catalog: avatarCatalog,
      manifest: avatarAssetManifest(avatarCatalog),
      formats: avatarTierFormats,
      sizes,
      assetRoot: path.join(repoRoot, 'frontend', 'public', 'images', 'avatar'),
      backendRoot: path.join(repoRoot, 'backend'),
    });
    expect(violations).toEqual([]);
  });
});
