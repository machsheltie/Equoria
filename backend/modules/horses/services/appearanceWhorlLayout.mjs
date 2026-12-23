/**
 * Reader-only composition for the two independent whorl observations.
 *
 * The hair block owns exact forehead and crest coordinates. The PRE regional
 * block records presence only across the combined body-neck region. Keeping
 * them as siblings prevents a regional flag from becoming an invented site or
 * being added to the existing facial/neck count.
 */
import { readHairBlock } from './appearanceHairModel.mjs';
import { observeRegionalWhorls } from './appearanceRegionalWhorls.mjs';

export function readWhorlLayout(options) {
  const { hairBlock, regionalWhorls } = options ?? {};
  const hair = readHairBlock(hairBlock);
  return {
    headAndCrest:
      hair.state === 'current' ? hair.block.development.whorls.map(whorl => ({ ...whorl })) : null,
    bodyNeckPresence: observeRegionalWhorls(regionalWhorls),
  };
}
