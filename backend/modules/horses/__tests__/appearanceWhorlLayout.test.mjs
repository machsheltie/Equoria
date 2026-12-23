import { describe, expect, it } from '@jest/globals';
import { buildFoundationHairBlock } from '../services/appearanceHairModel.mjs';
import { founderRegionalWhorls } from '../services/appearanceRegionalWhorls.mjs';
import { readWhorlLayout } from '../services/appearanceWhorlLayout.mjs';

const half = () => 0.5;

function hairWithCrestWhorl() {
  const hair = buildFoundationHairBlock({ rng: half });
  return {
    ...hair,
    development: {
      ...hair.development,
      whorls: [...hair.development.whorls, { site: 'crest', vertical: 65, lateral: -4, direction: 'clockwise' }],
    },
  };
}

describe('Equoria-8xxnf.44 | source-independent whorl layout', () => {
  it('keeps exact head and crest whorls separate from body-neck presence', () => {
    const hair = hairWithCrestWhorl();
    const regional = founderRegionalWhorls('Andalusian', 42);

    const layout = readWhorlLayout({ hairBlock: hair, regionalWhorls: regional });

    expect(layout.headAndCrest).toEqual(hair.development.whorls);
    expect(layout.headAndCrest).not.toBe(hair.development.whorls);
    expect(layout.headAndCrest[0]).not.toBe(hair.development.whorls[0]);
    expect(layout.bodyNeckPresence).not.toBeNull();
    expect(layout).not.toHaveProperty('total');
    expect(layout).not.toHaveProperty('bodyNeckCoordinates');
  });

  it('isolates unreadable siblings instead of inventing a layout', () => {
    const hair = hairWithCrestWhorl();
    const regional = founderRegionalWhorls('Andalusian', 42);

    expect(readWhorlLayout({ hairBlock: { ...hair, hairModelVersion: 99 }, regionalWhorls: regional })).toEqual({
      headAndCrest: null,
      bodyNeckPresence: expect.any(Object),
    });
    expect(readWhorlLayout({ hairBlock: hair, regionalWhorls: { ...regional, version: 99 } })).toEqual({
      headAndCrest: hair.development.whorls,
      bodyNeckPresence: null,
    });
    expect(readWhorlLayout({ hairBlock: null, regionalWhorls: null })).toEqual({
      headAndCrest: null,
      bodyNeckPresence: null,
    });
    expect(readWhorlLayout(null)).toEqual({
      headAndCrest: null,
      bodyNeckPresence: null,
    });
  });
});
