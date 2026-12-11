/**
 * Crest test catalog (Equoria-e31ko.2; design draft CR-10).
 *
 * The real catalog stays `ready: false` until the full starter art lands (CD-14), so
 * tests that need a successful validation pass this explicit catalog instead: its own
 * ids (never the real ones), `ready: true`, a small starter collection, plus an
 * unreleased option and a retired option of each kind for the refusal cases, and one
 * text/background pair the art pilot "disproved".
 */

const released = (id, extra = {}) => ({
  id,
  label: 'Test option',
  released: true,
  retired: false,
  ...extra,
});
const unreleased = (id, extra = {}) => ({ ...released(id, extra), released: false });
const retired = (id, extra = {}) => ({ ...released(id, extra), retired: true });

export const crestTestCatalog = Object.freeze({
  documentVersion: 1,
  assetRevision: 1,
  ready: true,
  shapes: [released('tshap1'), released('tshap2'), unreleased('tshap3'), retired('tshap4')],
  fieldPatterns: [
    released('tplan1', { plain: true }),
    released('tsplt1'),
    unreleased('tsplt2'),
    retired('tsplt3'),
  ],
  emblems: [released('temb01'), released('temb02'), unreleased('temb03'), retired('temb04')],
  bannerCuts: [released('tcut01'), released('tcut02'), unreleased('tcut03'), retired('tcut04')],
  colors: [
    released('tnavy1', { swatch: '#16213E' }),
    released('tivor1', { swatch: '#F5EFE0' }),
    released('tgold1', { swatch: '#D4A93C' }),
    released('tchar1', { swatch: '#3A3D43' }),
    unreleased('tunrc1', { swatch: '#FFFFFF' }),
    retired('trtcl1', { swatch: '#FFFFFF' }),
  ],
  // Gold on charcoal passes the computed ratio, but the pilot "showed" it unreadable.
  disprovedTextPairs: [['tgold1', 'tchar1']],
});

/** A valid crest for the test catalog; build a fresh copy per test. */
export function testCrest() {
  return {
    version: 1,
    shape: 'tshap1',
    fieldPattern: 'tplan1',
    emblem: 'temb01',
    crestColor: 'tnavy1',
    borderColor: 'tgold1',
    textColor: 'tivor1',
    bannerCut: 'tcut01',
  };
}
