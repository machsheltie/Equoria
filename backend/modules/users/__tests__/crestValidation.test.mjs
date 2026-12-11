/**
 * Stable crest catalog, validator, public projection, banner name and starter roll
 * (Equoria-e31ko.2; design draft CD-06 to CD-11, CD-14, CF-08, CF-10, CF-11, CR-07;
 * owner rulings Q-DESK-562..569).
 *
 * Pure rules: no database. The save service and routes that use them need the
 * `User.stableCrest` column (CB3), which is not built yet.
 */

import { describe, it, expect } from '@jest/globals';
import { avatarCatalog } from '../rules/avatarCatalog.mjs';
import { crestArtNeeded, crestCatalog } from '../rules/crestCatalog.mjs';
import { contrastRatio, crestMinimumContrast, readableTextColors } from '../rules/crestContrast.mjs';
import { crestDocumentMaxBytes, crestRefusals, validateCrestDocument } from '../rules/crestValidation.mjs';
import { toPublicCrest } from '../rules/crestPublicView.mjs';
import { bannerStableName } from '../rules/crestBannerName.mjs';
import { randomStarterCrest } from '../rules/crestStarter.mjs';
import { crestTestCatalog, testCrest } from './fixtures/crestTestCatalog.mjs';

const catalog = crestTestCatalog;

function expectRefused(result, reason) {
  expect(result).toEqual({ ok: false, reason, message: crestRefusals[reason] });
}

function releasedCopy(source) {
  const release = list => list.map(entry => ({ ...entry, released: true }));
  return {
    ...source,
    ready: true,
    shapes: release(source.shapes),
    fieldPatterns: release(source.fieldPatterns),
    emblems: release(source.emblems),
    bannerCuts: release(source.bannerCuts),
    colors: release(source.colors),
  };
}

const lists = ['shapes', 'fieldPatterns', 'emblems', 'bannerCuts', 'colors'];

describe('crest catalog (CD-08, CD-14; Q-DESK-562, 563, 564)', () => {
  const allOptions = lists.flatMap(name => crestCatalog[name]);

  it('holds the ruled counts: 5 shapes, 12 emblems, 3 banner shapes, 16 colors, split patterns plus plain', () => {
    expect(crestCatalog.shapes.map(entry => entry.label)).toEqual([
      'Classic shield',
      'Square-based shield',
      'Round-based shield',
      'Oval',
      'Diamond',
    ]);
    expect(crestCatalog.emblems.map(entry => entry.label)).toEqual([
      'Horse head',
      'Rearing horse',
      'Galloping horse',
      'Mare and foal',
      'Horseshoe',
      'Stirrup',
      'Star',
      'Crescent moon',
      'Horse constellation',
      'Lantern',
      'Oak leaf',
      'Wheat sheaf',
    ]);
    expect(crestCatalog.bannerCuts.map(entry => entry.label)).toEqual(['Swallowtail', 'Pointed', 'Square-cut']);
    expect(crestCatalog.colors.map(entry => entry.label)).toEqual([
      'Midnight Navy',
      'Royal Blue',
      'Sky Blue',
      'Teal',
      'Hunter Green',
      'Sage',
      'Claret',
      'Scarlet',
      'Plum',
      'Lavender',
      'Chestnut',
      'Fawn',
      'Ivory',
      'Charcoal',
      'Gold',
      'Silver',
    ]);
    const split = crestCatalog.fieldPatterns.filter(entry => entry.plain !== true);
    expect(split.map(entry => entry.label)).toEqual([
      'Split down the middle',
      'Split across',
      'Diagonal split',
      'Quartered',
    ]);
    expect(crestCatalog.fieldPatterns.filter(entry => entry.plain === true)).toHaveLength(1);
  });

  it('is not ready and offers nothing released before the art lands', () => {
    expect(crestCatalog.ready).toBe(false);
    expect(allOptions.filter(entry => entry.released)).toEqual([]);
  });

  it('uses opaque six-character ids, unique across the catalog and disjoint from the avatar catalog (CD-06a)', () => {
    const ids = allOptions.map(entry => entry.id);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9]{6}$/);
    }
    expect(new Set(ids).size).toBe(ids.length);

    const avatarIds = new Set();
    const collect = value => {
      if (Array.isArray(value)) {
        value.forEach(collect);
      } else if (value && typeof value === 'object') {
        if (typeof value.id === 'string') {
          avatarIds.add(value.id);
        }
        Object.values(value).forEach(collect);
      } else if (typeof value === 'string') {
        avatarIds.add(value);
      }
    };
    collect(avatarCatalog);
    expect(ids.filter(id => avatarIds.has(id))).toEqual([]);
  });

  it('gives every option an authored label, and every color a hex swatch', () => {
    for (const entry of allOptions) {
      expect(typeof entry.label).toBe('string');
      expect(entry.label.length).toBeGreaterThan(0);
    }
    for (const color of crestCatalog.colors) {
      expect(color.swatch).toMatch(/^#[0-9A-F]{6}$/);
    }
    for (const list of lists.filter(name => name !== 'colors')) {
      for (const entry of crestCatalog[list]) {
        expect(entry).not.toHaveProperty('swatch');
      }
    }
  });

  it('carries no price, source, theme, cost, bonus or number: a crest is cosmetic only (CX-01, Q-DESK-568)', () => {
    for (const entry of allOptions) {
      for (const key of ['price', 'source', 'theme', 'cost', 'bonus', 'upgrade']) {
        expect(entry).not.toHaveProperty(key);
      }
      expect(Object.values(entry).some(value => typeof value === 'number')).toBe(false);
    }
  });

  it('gives every crest color at least one text color that shows on it, so no ruled color is unusable', () => {
    for (const color of crestCatalog.colors) {
      const readable = readableTextColors(crestCatalog, {
        crestColor: color.id,
        borderColor: color.id,
        fieldPattern: crestCatalog.fieldPatterns.find(entry => entry.plain).id,
      });
      expect(readable.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('refuses every save while not ready, even a document built from its own ids', () => {
    const own = {
      version: 1,
      shape: crestCatalog.shapes[0].id,
      fieldPattern: crestCatalog.fieldPatterns[0].id,
      emblem: null,
      crestColor: crestCatalog.colors[0].id,
      borderColor: crestCatalog.colors[14].id,
      textColor: crestCatalog.colors[12].id,
      bannerCut: crestCatalog.bannerCuts[0].id,
    };
    expectRefused(validateCrestDocument(own, { catalog: crestCatalog }), 'notOpen');
  });

  it('accepts a real-catalog crest once the starter set is released', () => {
    const open = releasedCopy(crestCatalog);
    const rolled = randomStarterCrest(open, () => 0.5);
    expect(rolled).not.toBeNull();
    expect(validateCrestDocument(rolled, { catalog: open }).ok).toBe(true);
  });

  it('lists the art needed, from the catalog and the ruled painting', () => {
    const rows = crestArtNeeded();
    const named = (layer, kind = 'crest') => rows.filter(row => row.layer === layer && row.kind === kind);
    expect(named('field')).toHaveLength(5);
    expect(named('border')).toHaveLength(5);
    expect(named('shade')).toHaveLength(5);
    expect(named('patternMask')).toHaveLength(5 * 4);
    expect(named('emblem')).toHaveLength(12);
    expect(named('emblemDetail')).toHaveLength(12);
    expect(named('cloth', 'banner')).toHaveLength(3);
    expect(named('trim', 'banner')).toHaveLength(3);
    expect(named('shade', 'banner')).toHaveLength(3);
    expect(named('hardware', 'banner')).toHaveLength(3);
    expect(named('placeholderShield')).toHaveLength(1);
    expect(rows.filter(row => row.kind === 'scene').map(row => row.layer)).toEqual([
      'workshopPainting',
      'workshopPaintingPhone',
    ]);
    // Colors are tinted in the browser: no layer is listed per color.
    expect(rows.some(row => crestCatalog.colors.some(color => row.option.includes(color.label)))).toBe(false);
    // The emblem detail layer is never exported at the badge tier (CA-11).
    for (const row of named('emblemDetail')) {
      expect(row.tiers).not.toContain('badge');
    }
    for (const row of rows.filter(entry => entry.kind === 'banner')) {
      expect(row.tiers).toEqual(['full', 'mid']);
    }
  });
});

describe('crest contrast (CF-08, CD-09)', () => {
  it('computes the WCAG ratio: black on white is 21:1, a color on itself 1:1', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#808080', '#808080')).toBeCloseTo(1, 5);
  });

  it('shows ivory on navy, hides gold on gold, and ignores the border when the pattern is plain', () => {
    const plain = { crestColor: 'tnavy1', borderColor: 'tivor1', fieldPattern: 'tplan1' };
    expect(readableTextColors(catalog, plain)).toContain('tivor1');
    expect(readableTextColors(catalog, { ...plain, crestColor: 'tgold1', borderColor: 'tgold1' })).not.toContain(
      'tgold1',
    );
    // On a split field the text must also show on the border color.
    const split = { crestColor: 'tnavy1', borderColor: 'tivor1', fieldPattern: 'tsplt1' };
    expect(readableTextColors(catalog, split)).not.toContain('tivor1');
  });
});

describe('validateCrestDocument (CR-12)', () => {
  it('accepts a starter crest and returns a freshly built copy', () => {
    const crest = testCrest();
    const result = validateCrestDocument(crest, { catalog });
    expect(result).toEqual({ ok: true, document: crest });
    expect(result.document).not.toBe(crest);
  });

  it('accepts no emblem, and a split pattern with a text color readable on both colors', () => {
    expect(validateCrestDocument({ ...testCrest(), emblem: null }, { catalog }).ok).toBe(true);
    const split = { ...testCrest(), fieldPattern: 'tsplt1', borderColor: 'tchar1' };
    expect(validateCrestDocument(split, { catalog }).ok).toBe(true);
  });

  it('refuses a document that is not a plain object, or has a wrong version', () => {
    for (const input of [null, 'crest', 7, [], undefined]) {
      expectRefused(validateCrestDocument(input, { catalog }), 'unreadable');
    }
    expectRefused(validateCrestDocument({ ...testCrest(), version: 2 }, { catalog }), 'unreadable');
    expectRefused(validateCrestDocument({ ...testCrest(), version: '1' }, { catalog }), 'unreadable');
  });

  it('refuses free image uploads: any extra key, url, data uri or image field (CF-03, CD-12)', () => {
    for (const extra of [
      { crestUrl: 'https://example.com/crest.png' },
      { bannerImage: 'data:image/png;base64,AAAA' },
      { image: 'x' },
      { hex: '#ff00ff' },
    ]) {
      expectRefused(validateCrestDocument({ ...testCrest(), ...extra }, { catalog }), 'unreadable');
    }
    const missing = testCrest();
    delete missing.bannerCut;
    expectRefused(validateCrestDocument(missing, { catalog }), 'unreadable');
    const polluted = JSON.parse(
      JSON.stringify(testCrest()).replace('"version"', '"__proto__":{"ready":true},"version"'),
    );
    expectRefused(validateCrestDocument(polluted, { catalog }), 'unreadable');
  });

  it('refuses free text, hex colors, urls, unknown ids, unreleased ids and ids of the wrong kind', () => {
    const refusedFields = {
      shape: ['#ff00ff', 'https://example.com/a.png', 'zzzzzz', 'tshap3', 'tnavy1', 5, null, undefined],
      fieldPattern: ['tshap1', 'tsplt2', '#fff', 0],
      emblem: ['tshap1', 'temb03', 'data:image/png;base64,AAAA', 3, undefined],
      crestColor: ['#16213E', 'tunrc1', 'tcut01', null],
      borderColor: ['#F5EFE0', 'tunrc1', 'temb01', null],
      textColor: ['#F5EFE0', 'tunrc1', 'tplan1', null],
      bannerCut: ['tcut03', 'tshap1', {}, []],
    };
    for (const [field, values] of Object.entries(refusedFields)) {
      for (const value of values) {
        const crest = { ...testCrest(), [field]: value };
        expectRefused(validateCrestDocument(crest, { catalog }), 'unavailable');
      }
    }
  });

  it('refuses a text color that will not show, and a pair the art pilot disproved (CD-09)', () => {
    expectRefused(validateCrestDocument({ ...testCrest(), textColor: 'tnavy1' }, { catalog }), 'lowContrast');
    // Gold on charcoal clears 4.5:1 by arithmetic, but is on the disproved list.
    expect(contrastRatio('#D4A93C', '#3A3D43')).toBeGreaterThanOrEqual(crestMinimumContrast);
    const disproved = { ...testCrest(), crestColor: 'tchar1', textColor: 'tgold1', borderColor: 'tnavy1' };
    expectRefused(validateCrestDocument(disproved, { catalog }), 'lowContrast');
    // The same gold on the same charcoal is fine once the list no longer names the pair.
    const cleared = { ...catalog, disprovedTextPairs: [] };
    expect(validateCrestDocument(disproved, { catalog: cleared }).ok).toBe(true);
    // Ivory text on an ivory-split field is refused only because the pattern splits.
    const crest = { ...testCrest(), borderColor: 'tivor1' };
    expect(validateCrestDocument(crest, { catalog }).ok).toBe(true);
    expectRefused(validateCrestDocument({ ...crest, fieldPattern: 'tsplt1' }, { catalog }), 'lowContrast');
  });

  it('keeps a retired option for a player already holding it, and refuses it as a new choice (CD-11)', () => {
    const crest = { ...testCrest(), shape: 'tshap4', emblem: 'temb04', bannerCut: 'tcut04' };
    expectRefused(validateCrestDocument(crest, { catalog }), 'unavailable');
    expectRefused(validateCrestDocument(crest, { catalog, previousDocument: testCrest() }), 'unavailable');
    const previousDocument = JSON.parse(JSON.stringify(crest));
    expect(validateCrestDocument(crest, { catalog, previousDocument }).ok).toBe(true);
    // Holding it in one field does not open it in another, and a changed color still validates.
    const moved = { ...testCrest(), crestColor: 'tchar1', borderColor: 'tnavy1', textColor: 'tivor1', shape: 'tshap4' };
    expect(validateCrestDocument(moved, { catalog, previousDocument }).ok).toBe(true);
    expectRefused(
      validateCrestDocument({ ...testCrest(), fieldPattern: 'tsplt3' }, { catalog, previousDocument }),
      'unavailable',
    );
  });

  it('never echoes a rejected id or key in its message (CR-07)', () => {
    const result = validateCrestDocument({ ...testCrest(), emblem: 'zzzzzz', crestUrl: 'x' }, { catalog });
    expect(result.ok).toBe(false);
    const unavailable = validateCrestDocument({ ...testCrest(), emblem: 'zzzzzz' }, { catalog });
    for (const refusal of [result, unavailable]) {
      expect(refusal.message).not.toMatch(/zzzzzz|emblem|crestUrl/);
    }
  });

  it('refuses a normalized document over 1 KB (CD-07)', () => {
    const longId = `t${'x'.repeat(crestDocumentMaxBytes)}`;
    const big = {
      ...catalog,
      bannerCuts: [...catalog.bannerCuts, { id: longId, label: 'Test', released: true, retired: false }],
    };
    expectRefused(validateCrestDocument({ ...testCrest(), bannerCut: longId }, { catalog: big }), 'unavailable');
  });

  it('refuses every save when the catalog is not ready, whatever was sent', () => {
    const closed = { ...catalog, ready: false };
    expectRefused(validateCrestDocument(testCrest(), { catalog: closed }), 'notOpen');
    expectRefused(validateCrestDocument('garbage', { catalog: closed }), 'notOpen');
  });
});

describe('toPublicCrest (CD-06b, CD-11)', () => {
  it('shows the version and the seven choices, never an unlisted key', () => {
    const stored = { ...testCrest(), ownerId: 'user-1', grantId: 'g1', settings: { stableName: 'x' } };
    const view = toPublicCrest(stored, catalog);
    expect(Object.keys(view).sort()).toEqual(
      ['version', 'shape', 'fieldPattern', 'emblem', 'crestColor', 'borderColor', 'textColor', 'bannerCut'].sort(),
    );
    expect(JSON.stringify(view)).not.toMatch(/user-1|grantId|stableName/);
  });

  it('shows no crest for no document, an unknown version or something that is not a document', () => {
    for (const stored of [null, undefined, 'crest', 3, { ...testCrest(), version: 2 }]) {
      expect(toPublicCrest(stored, catalog)).toBeNull();
    }
  });

  it('keeps a no-emblem crest as null and adds render data only for retired parts', () => {
    expect(toPublicCrest({ ...testCrest(), emblem: null }, catalog).emblem).toBeNull();
    expect(toPublicCrest(testCrest(), catalog)).not.toHaveProperty('retired');
    const view = toPublicCrest({ ...testCrest(), emblem: 'temb04', crestColor: 'trtcl1' }, catalog);
    expect(view.retired).toEqual({
      emblem: { label: 'Test option' },
      crestColor: { label: 'Test option', swatch: '#FFFFFF' },
    });
  });
});

describe('bannerStableName (Q-DESK-565)', () => {
  it('shows no name for a blank, missing or non-text stable name, never the username', () => {
    for (const stored of [undefined, null, '', '   ', '​﻿', '\n\t', 42, {}, []]) {
      expect(bannerStableName(stored)).toBeNull();
    }
    expect(bannerStableName.length).toBe(1); // it is given the stable name only, never a username
  });

  it('shows a clean name: controls and bidi marks dropped, spaces collapsed, NFC applied', () => {
    expect(bannerStableName("  Stacey's   Barn  ")).toBe("Stacey's Barn");
    expect(bannerStableName('Moon‮lit⁦ Acres\u0000')).toBe('Moonlit Acres');
    expect(bannerStableName('Moon\nlit\tAcres')).toBe('Moon lit Acres');
    expect(bannerStableName('Café Stud')).toBe('Café Stud');
  });
});

describe('randomStarterCrest (CF-10)', () => {
  const open = releasedCopy(crestCatalog);

  it('rolls only valid crests, whatever the dice say', () => {
    let seed = 12345;
    const dice = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let roll = 0; roll < 200; roll += 1) {
      const crest = randomStarterCrest(open, dice);
      expect(validateCrestDocument(crest, { catalog: open }).ok).toBe(true);
    }
    for (const fixed of [0, 0.999999]) {
      expect(
        validateCrestDocument(
          randomStarterCrest(open, () => fixed),
          { catalog: open },
        ).ok,
      ).toBe(true);
    }
  });

  it('can roll no emblem, and rolls only released, non-retired options', () => {
    expect(randomStarterCrest(open, () => 0).emblem).toBeNull();
    expect(randomStarterCrest(open, () => 0.5).emblem).not.toBeNull();
    // The fixture has unreleased and retired options of every kind; none may be rolled.
    for (let roll = 0; roll < 100; roll += 1) {
      const crest = randomStarterCrest(catalog, Math.random);
      expect(['tshap1', 'tshap2']).toContain(crest.shape);
      expect(['tplan1', 'tsplt1']).toContain(crest.fieldPattern);
      expect([null, 'temb01', 'temb02']).toContain(crest.emblem);
      expect(['tcut01', 'tcut02']).toContain(crest.bannerCut);
      for (const color of [crest.crestColor, crest.borderColor, crest.textColor]) {
        expect(['tnavy1', 'tivor1', 'tgold1', 'tchar1']).toContain(color);
      }
    }
  });

  it('rolls nothing from a catalog with nothing released', () => {
    expect(randomStarterCrest(crestCatalog)).toBeNull();
  });
});
