/**
 * birthAppearance.mjs
 *
 * A newborn's finished coat in one call (Equoria-8xxnf.20): its old genes, what it
 * shows, its hidden genes and its hidden values, agreeing with each other but for one thing:
 * a marking flag (sooty, flaxen, pangare, rabicano) can differ from its hidden value. A
 * foal's rabicano flag is inherited by today's rule and its hidden rabicano value from its
 * parents' hidden values, and neither is fitted to the other. The other three are fitted
 * only where the breed's average is a share of its horses, and not in today's result for a
 * foal. The horse shows the flag; never change a coat to make the two agree.
 *
 *   foundBirthAppearance: a horse without parents, from its breed's odds;
 *   foalBirthAppearance: a foal, from its parents' rows.
 *
 * Both try the new genetics first. When that refuses or fails, the same call returns
 * today's result (`source: 'fallback'` with a reason code) and logs one warning, so no
 * birth or purchase is lost. "Never throws" holds for the new genetics only: an error in
 * today's functions reaches the caller, exactly as in the game now.
 *
 * Two random sources, never mixed: `rng` rolls everything the live game rolls (genes,
 * names, markings), `hiddenRng` every hidden value. The face and leg white a horse without
 * parents gets from its white-pattern genes, and a foal's from its parents, comes from the
 * hidden values (birthMarkings.mjs).
 *
 * `phenotype` has exactly today's keys and today's marking words (Q-DESK-1123 A). A coat is
 * fixed at birth, so there is no age or season input (Q-DESK-1097 A, Q-DESK-1100 A). The
 * picture is not chosen here: createHorse picks it from the color name.
 *
 * Dark until the genetics cutover (Q-GEN-CUTOVER): only the hidden reader of a
 * foal's parents calls it, and nothing calls that. Pure: no database access.
 */

import logger from '../../../utils/logger.mjs';
import { breedFoalGenes, withBayBandTokens } from './appearanceFoalGenes.mjs';
import { generateFounderAppearanceGenome } from './appearanceFounderGeneration.mjs';
import { appearanceGenomeWriteFields, buildGenomeNativeRecord } from './appearanceGenomeRecord.mjs';
import { resolveMolecularPhenotypeName } from './appearancePhenotypeNaming.mjs';
import { cryptoRandom } from './appearanceTendencyModel.mjs';
import {
  buildBreedSeedTendencyRecord,
  buildInheritedTendencyRecord,
  readAppearanceTendencyRecord,
  withFlaggedTendencies,
} from './appearanceTendencyRecord.mjs';
import { foalBirthMarkings, founderBirthMarkings } from './birthMarkings.mjs';
import { inheritColorGenotype } from './breedingColorInheritanceService.mjs';
import { dilutedColorName, familyShadeNames } from './coatColorNaming.mjs';
import { coreLoci, generateGenotype } from './genotypeGenerationService.mjs';
import { generateMarkings, inheritMarkings, limitFaceToSex } from './markingGenerationService.mjs';
import { calculateBreedPhenotype } from './phenotypeCalculationService.mjs';

/** The new genetics cannot make this coat; `reason` is a code, safe to log. */
class BirthRefusal extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

function need(condition, reason) {
  if (!condition) {
    throw new BirthRefusal(reason);
  }
}

/**
 * The genes as the namer reads them. Eden White never changes the base color (q420). A gene
 * today's game does not write for this breed stays out while the horse has no copy of it, so a
 * name picked from the text of the genes comes out as it does today.
 */
function namingGenes(colorGenotype, breedGeneticProfile) {
  const writtenToday = [...coreLoci, ...Object.keys(breedGeneticProfile?.allowedAlleles ?? {})];
  return Object.fromEntries(
    Object.entries({ ...colorGenotype, EDXW: 'n/n' }).filter(
      ([locus, pair]) => writtenToday.includes(locus) || pair !== 'n/n',
    ),
  );
}

const agoutiPairsOf = breedGeneticProfile => breedGeneticProfile?.allowedAlleles?.A_Agouti;

function storedGenome(genome) {
  const built = buildGenomeNativeRecord(genome);
  need(built.status === 'built', 'genomeRecordRefused');
  return { appearanceGenome: built.record, colorGenotype: built.colorGenotype };
}

/** A founder's hidden values around everything its breed says about them. */
const founderTendencies = ({ breedGeneticProfile, hiddenRng }, coat) =>
  buildBreedSeedTendencyRecord({
    breedMeans: breedGeneticProfile?.appearanceTendencyMeans,
    rabicanoPrevalence: breedGeneticProfile?.booleanModifiersPrevalence?.rabicano,
    pigmentPriorScores: breedGeneticProfile?.pigmentPriorScores,
    markingBias: breedGeneticProfile?.markingBias,
    hairPriorScores: breedGeneticProfile?.hairPriorScores,
    rng: hiddenRng,
    ...coat,
  });

function newFounder({ breedName, breedGeneticProfile, sex, rng, hiddenRng }) {
  need(breedName, 'breedNameMissing');
  const founder = generateFounderAppearanceGenome({ breedName, breedGeneticProfile, sex, rng });
  need(founder.status === 'generated', founder.reason);
  const { appearanceGenome, colorGenotype } = storedGenome(founder.genome);
  const genes = namingGenes(colorGenotype, breedGeneticProfile);
  const color = calculateBreedPhenotype(genes, breedGeneticProfile, rng);
  const { markings, ...white } = founderBirthMarkings({
    breedName,
    breedGeneticProfile,
    colorName: color.colorName,
    colorGenotype,
    sex,
    rng,
    hiddenRng,
  });
  const phenotype = { ...color, ...markings };
  const appearanceTendencies = founderTendencies(
    { breedGeneticProfile, hiddenRng },
    { colorGenotype, phenotype, white },
  );
  const { state, record } = readAppearanceTendencyRecord(appearanceTendencies);
  need(state === 'current', 'tendencyRecordUnusable');
  // A founder without it could never have a new foal: every one would be refused for it.
  need(record.pigment?.status === 'current', 'pigmentUnknown');
  return { colorGenotype, phenotype, appearanceGenome, appearanceTendencies };
}

/**
 * A foal's color. The six families take their shade from its hidden values, which it has
 * from its parents; every other coat keeps the live name and shade.
 */
function foalColor(coat, tendencies, { sire, dam, sex, breedGeneticProfile, rng }) {
  const shadeBias = breedGeneticProfile?.shadeBias ?? null;
  const genes = namingGenes(coat.colorGenotype, breedGeneticProfile);
  const color = calculateBreedPhenotype(genes, breedGeneticProfile, rng, { sire, dam });
  const named = resolveMolecularPhenotypeName(
    coat.appearanceGenome,
    { colorGenotype: coat.colorGenotype, sex },
    tendencies,
    { shadeBias },
  );
  need(named.status === 'resolved', 'namingRejected');
  // Without a stored shade every foal would be the middle one, and most shades would be lost.
  need(named.phenotype.pigmentAxesSource === 'storedPigment', 'pigmentUnknown');
  const family = familyShadeNames[dilutedColorName(genes, color.isRoan)];
  if (!family || color.isGrey || color.isAppaloosa || color.isWhite || color.isBrindle) {
    return color;
  }
  const colorName = named.phenotype.baseColorName;
  need(Object.values(family).flat().includes(colorName), 'nameDisagrees');
  return { ...color, colorName, shade: 'standard' };
}

/** A parent as foalBirthMarkings reads it, its hidden white checked first. */
function markingParent({ breedId, phenotype, colorGenotype, appearanceTendencies }) {
  const { record } = readAppearanceTendencyRecord(appearanceTendencies);
  return { breedId, phenotype, colorGenotype, ordinaryWhite: record?.ordinaryWhite };
}

function newFoal(input) {
  const { sire, dam, breedId, breedName, breedGeneticProfile, sex, relatedness } = input;
  const { rng, hiddenRng } = input;
  // A forgotten field does harm without an error, so it is refused: without the name an approved
  // hidden gene is dropped, without the ids a mixed-breed foal counts as purebred.
  need(breedName, 'breedNameMissing');
  need(sire && dam, 'parentMissing');
  need([breedId, sire.breedId, dam.breedId].every(Number.isInteger), 'breedIdMissing');

  const bred = breedFoalGenes({ sire, dam, foalSex: sex, breedName, breedGeneticProfile, rng });
  need(bred.status === 'bred', bred.reason);

  const parentTendencies = {
    sireTendencies: sire.appearanceTendencies,
    damTendencies: dam.appearanceTendencies,
  };
  const allowedAgoutiPairs = agoutiPairsOf(breedGeneticProfile);
  // The black score comes first: it decides seal brown and wild bay, so genes and name wait for it.
  const inherited = buildInheritedTendencyRecord({
    ...parentTendencies,
    relatedness,
    allowedAgoutiPairs,
    rng: hiddenRng,
    white: null,
  });
  need(inherited.status === 'current', 'tendencyRecordUnusable');

  const { bayBlackDistribution } = inherited.values;
  const coat = storedGenome(
    withBayBandTokens(bred.genome, bayBlackDistribution, allowedAgoutiPairs),
  );
  const color = foalColor(coat, inherited, input);
  const { markings, ordinaryWhite, development } = foalBirthMarkings({
    sire: markingParent(sire),
    dam: markingParent(dam),
    breedId,
    breedName,
    breedGeneticProfile,
    colorName: color.colorName,
    colorGenotype: coat.colorGenotype,
    sex,
    relatedness,
    rng,
    hiddenRng,
  });
  const phenotype = { ...color, ...markings };
  // Last, because flaxen counts only on a chestnut name.
  const appearanceTendencies = withFlaggedTendencies(
    { ...inherited, ordinaryWhite, ...(development && { development }) },
    {
      ...parentTendencies,
      phenotype,
      breedMeans: breedGeneticProfile?.appearanceTendencyMeans,
      rng: hiddenRng,
    },
  );
  return { ...coat, phenotype, appearanceTendencies };
}

/** A new horse as the shop makes it today. */
function todaysFounder(input) {
  const { breedName, breedGeneticProfile, sex, rng } = input;
  const colorGenotype = generateGenotype(breedGeneticProfile, rng);
  const color = calculateBreedPhenotype(colorGenotype, breedGeneticProfile, rng);
  const markings = generateMarkings(
    breedGeneticProfile,
    color.colorName,
    rng,
    colorGenotype,
    sex,
    breedName,
  );
  const phenotype = { ...color, ...limitFaceToSex(markings, breedGeneticProfile, sex) };
  return {
    colorGenotype,
    phenotype,
    ...appearanceGenomeWriteFields(colorGenotype, sex),
    appearanceTendencies: founderTendencies(input, { colorGenotype, phenotype }),
  };
}

/** A foal as foalingService.mjs and createHorse make it today; either parent's row may be missing. */
function todaysFoal(input) {
  const { sire, dam, breedName, breedGeneticProfile, sex, relatedness, rng, hiddenRng } = input;
  const genesOf = { sire: sire?.colorGenotype ?? null, dam: dam?.colorGenotype ?? null };
  const colorGenotype = inheritColorGenotype(genesOf.sire, genesOf.dam, breedGeneticProfile, rng);
  const color = calculateBreedPhenotype(colorGenotype, breedGeneticProfile, rng, { sire, dam });
  const markingArgs = [breedGeneticProfile, color.colorName, rng, colorGenotype];
  const markings =
    sire?.phenotype && dam?.phenotype
      ? inheritMarkings(sire.phenotype, dam.phenotype, ...markingArgs, genesOf, breedName)
      : generateMarkings(...markingArgs, sex, breedName, [sire?.phenotype, dam?.phenotype]);
  const phenotype = { ...color, ...limitFaceToSex(markings, breedGeneticProfile, sex) };
  return {
    colorGenotype,
    phenotype,
    ...appearanceGenomeWriteFields(colorGenotype, sex),
    appearanceTendencies: buildInheritedTendencyRecord({
      sireTendencies: sire?.appearanceTendencies ?? null,
      damTendencies: dam?.appearanceTendencies ?? null,
      relatedness,
      colorGenotype,
      phenotype,
      rng: hiddenRng,
    }),
  };
}

/** The new coat, or today's with the reason. The log never holds the error: it can name genes. */
function bornBy(makeNew, makeTodays, input, who) {
  let fallbackReason;
  try {
    return { ...makeNew(input), source: 'new', fallbackReason: null };
  } catch (error) {
    fallbackReason = error instanceof BirthRefusal ? error.reason : 'birthFailed';
  }
  // The switch-over log watch searches for these exact words.
  logger.warn(`[birthAppearance] ${who} fell back to old inheritance (reason: ${fallbackReason})`);
  return { ...makeTodays(input), source: 'fallback', fallbackReason };
}

/**
 * The finished coat of a horse without parents.
 *
 * @param {{ breedName: string, breedGeneticProfile: object|null, sex: string,
 *   rng?: () => number, hiddenRng?: () => number }} input
 * @returns {{ colorGenotype: object, phenotype: object, appearanceGenome: object,
 *   appearanceTendencies: object, source: 'new'|'fallback', fallbackReason: string|null }}
 */
export function foundBirthAppearance({
  breedName,
  breedGeneticProfile,
  sex,
  rng = Math.random,
  hiddenRng = cryptoRandom,
}) {
  const input = { breedName, breedGeneticProfile, sex, rng, hiddenRng };
  return bornBy(newFounder, todaysFounder, input, 'A new horse');
}

/**
 * The finished coat of a foal. A parent is its row with seven fields: `id, sex, breedId,
 * colorGenotype, phenotype, appearanceGenome, appearanceTendencies`; it is never changed.
 *
 * @param {{ sire: object, dam: object, breedId: number, breedName: string,
 *   breedGeneticProfile: object|null, sex: string,
 *   relatedness?: { sireInbreeding?: number, damInbreeding?: number },
 *   rng?: () => number, hiddenRng?: () => number }} input
 * @returns {{ colorGenotype: object, phenotype: object, appearanceGenome: object,
 *   appearanceTendencies: object, source: 'new'|'fallback', fallbackReason: string|null }}
 */
export function foalBirthAppearance({
  sire,
  dam,
  breedId,
  breedName,
  breedGeneticProfile,
  sex,
  relatedness = {},
  rng = Math.random,
  hiddenRng = cryptoRandom,
}) {
  const input = {
    sire,
    dam,
    breedId,
    breedName,
    breedGeneticProfile,
    sex,
    relatedness,
    rng,
    hiddenRng,
  };
  const who = `A foal of sire ${sire?.id ?? 'unknown'} and dam ${dam?.id ?? 'unknown'}`;
  return bornBy(newFoal, todaysFoal, input, who);
}
