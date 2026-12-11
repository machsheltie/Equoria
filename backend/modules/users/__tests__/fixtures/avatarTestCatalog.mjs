/**
 * Avatar test catalog (Equoria-e31ko.1; design draft R-10).
 *
 * The real catalog stays `ready: false` until the full starter art lands (D-13), so
 * tests that need a successful validation pass this explicit catalog instead: its own
 * ids (never the real ones), `ready: true`, a small starter collection, one released
 * piece that is not a starter piece (owned only), plus an unreleased and a retired
 * option for the refusal cases.
 */

const released = (id, extra = {}) => ({
  id,
  label: 'Test option',
  released: true,
  retired: false,
  ...extra,
});

export const avatarTestCatalog = Object.freeze({
  documentVersion: 1,
  assetRevision: 1,
  ready: true,
  bases: [released('tbasef'), released('tbasem')],
  skinTones: [released('tskin1'), released('tskin2', { retired: true })],
  eyeColors: [released('teye01')],
  hairStyles: [released('thair1'), { ...released('thair2'), released: false }],
  hairLengths: [released('tlen01', { parts: ['hairBack', 'hairFront', 'hairCrown'] })],
  hairColors: [released('thcol1')],
  garmentColors: [
    released('tcol01'),
    released('tcol02'),
    { ...released('tcol03'), released: false },
  ],
  items: [
    released('tshrt1', { slot: 'shirt', colors: ['tcol01', 'tcol02'], parts: ['main'] }),
    released('tretd1', { slot: 'shirt', colors: ['tcol01'], parts: ['main'], retired: true }),
    {
      ...released('tunrl1', { slot: 'shirt', colors: ['tcol01'], parts: ['main'] }),
      released: false,
    },
    released('tlegs1', {
      slot: 'legwear',
      colors: ['tcol01', 'tcol03'],
      parts: ['upper', 'lower'],
      overBoots: true,
    }),
    released('tboot1', { slot: 'boots', colors: ['tcol02'], parts: ['main'] }),
    released('thelm1', { slot: 'headwear', colors: ['tcol01'], parts: ['main'] }),
    released('tglas1', { slot: 'eyewear', colors: ['tcol02'], parts: ['main'] }),
    released('tshow1', { slot: 'jacket', colors: ['tcol01', 'tcol02'], parts: ['main'] }),
  ],
  starterItems: ['tshrt1', 'tretd1', 'tunrl1', 'tlegs1', 'tboot1', 'thelm1', 'tglas1'],
  incompatiblePairs: [['thelm1', 'tglas1']],
});

/** A valid starter look for the test catalog; build a fresh copy per test. */
export function testLook() {
  return {
    version: 1,
    base: 'tbasef',
    skinTone: 'tskin1',
    eyeColor: 'teye01',
    hairStyle: 'thair1',
    hairLength: 'tlen01',
    hairColor: 'thcol1',
    outfit: {
      shirt: { item: 'tshrt1', color: 'tcol02', entry: null },
      legwear: { item: 'tlegs1', color: 'tcol01', entry: null },
      boots: { item: 'tboot1', color: 'tcol02', entry: null },
      jacket: null,
      gloves: null,
      headwear: { item: 'thelm1', color: 'tcol01', entry: null },
      eyewear: null,
    },
  };
}
