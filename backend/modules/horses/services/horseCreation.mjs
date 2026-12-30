/**
 * The horse-insert command (Equoria-q4uem.7 S2, command/query split of the former
 * horseModelService). createHorse writes one horse on the caller's transaction
 * client (or the global client) and is the funnel every acquisition path uses.
 * The by-id read lives in horseRouteQueries.mjs.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { validateConformationScores } from './conformationService.mjs';
import { validateGaitScores, generateGaitScores } from './gaitService.mjs';
import { generateTemperament } from './temperamentService.mjs';
import { generateGenotype } from './genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from './phenotypeCalculationService.mjs';
import { generateMarkings } from './markingGenerationService.mjs';
import { coatImageUrl, hasNoChosenPicture } from './coatImageService.mjs';
import { appearanceGenomeWriteFields, sexChromosomesFor } from './appearanceGenomeRecord.mjs';
import {
  buildBreedSeedTendencyRecord,
  buildInheritedTendencyRecord,
  quarantinedTendencyRecord,
} from './appearanceTendencyRecord.mjs';
import { pedigreeInbreeding } from './appearancePigmentModel.mjs';
import { fetchPedigreeGraph } from './pedigreeWalker.mjs';

/** The breed id a createHorse call names, in any of its accepted shapes. */
function breedIdOf(breedId, breed) {
  if (typeof breedId === 'number') {
    return breedId;
  }
  if (breed && typeof breed === 'object' && breed.connect && breed.connect.id) {
    return breed.connect.id;
  }
  return typeof breed === 'number' ? breed : null;
}

/**
 * Equoria-de7ts: a new horse of a breed with coat-color pictures gets the one of
 * its color. A caller-chosen imageUrl wins; a color with no picture keeps the
 * column default (the breed's one picture).
 */
async function chooseCoatImageUrl(client, resolvedBreedId, phenotype, imageUrl) {
  if (!hasNoChosenPicture(imageUrl) || resolvedBreedId === null || !phenotype) {
    return imageUrl;
  }
  const breedRow = await client.breed.findUnique({
    where: { id: resolvedBreedId },
    select: { name: true },
  });
  return (breedRow && coatImageUrl(breedRow.name, phenotype)) || imageUrl;
}

/**
 * Equoria-576c0.5 (owner ruling 2026-10-19, O5 option A): every horse has a
 * temperament and gait scores. A caller that omits either gets the same roll a new
 * horse of its breed gets (the breed's temperament weights; the breed's gait ranges,
 * special gaits only for a gaited breed). A breed with no weights or ranges throws:
 * the horse is not created, never given a guessed value.
 */
async function breedRolledTemperamentAndGaits(client, resolvedBreedId, temperament, gaitScores) {
  if (temperament && gaitScores) {
    return { temperament, gaitScores };
  }
  const breedRow = await client.breed.findUnique({
    where: { id: resolvedBreedId },
    select: { name: true },
  });
  if (!breedRow) {
    throw new Error(`Breed ${resolvedBreedId} not found`);
  }
  return {
    temperament: temperament || generateTemperament(breedRow.name),
    gaitScores: gaitScores || generateGaitScores(breedRow.name),
  };
}

/** Generations read above the parents to measure their inbreeding (Equoria-8xxnf.9). */
const pigmentPedigreeGenerations = 6;

/**
 * The parents' inbreeding coefficients for the pigment Mendelian sampling,
 * read on the insert's client. A read failure reaches the caller: below it
 * gives a quarantined record, like the parents' own read; the hidden reader of
 * a foal's parents (Equoria-8xxnf.49) lets it stop the birth.
 */
export async function parentInbreeding(client, sireId, damId) {
  const graph = await fetchPedigreeGraph(
    [sireId, damId].filter(Boolean),
    pigmentPedigreeGenerations,
    {},
    client,
  );
  return {
    sireInbreeding: sireId ? pedigreeInbreeding(graph, sireId) : 0,
    damInbreeding: damId ? pedigreeInbreeding(graph, damId) : 0,
  };
}

/**
 * The genes and coats of the parents that are known, for the leopard family's amount of white
 * (Q-DESK-1252, Equoria-yew2m) and the sparse mane and tail (Q-DESK-1315 A), read on the insert's
 * client; null for a horse without parents.
 */
async function coatParentsOf(client, sireId, damId) {
  const ids = [sireId, damId].filter(Boolean);
  if (ids.length === 0) {
    return null;
  }
  const rows = await client.horse.findMany({
    where: { id: { in: ids } },
    select: { id: true, colorGenotype: true, phenotype: true },
  });
  const parent = id => rows.find(row => row.id === id) ?? null;
  return { sire: parent(sireId), dam: parent(damId) };
}

/**
 * Genetics slice 4 (owner q417-q419, q439): the horse's hidden appearance
 * tendencies, read on the same client as the insert. A horse with a parent
 * inherits (a parent without a current record quarantines it, never a breed
 * guess); a horse without parents gets its breed's means. Never throws: a
 * failure stores a quarantined record and the horse is still created. The
 * draws use their own random source (`tendencyRng`, default the OS source),
 * so no existing roll changes. Equoria-8xxnf.9 adds the pigment block: a foal
 * inherits it with relatedness-adjusted sampling, a founder draws it around
 * its breed's priors (rabicano from the breed's legacy prevalence).
 * Equoria-8xxnf.13 adds the dark ordinary-white and development blocks: a foal
 * inherits from its parents' breeding values, a founder draws around its
 * breed's marking data, and both are conditioned on the marking words the
 * horse is created with (`phenotype`), so the cutover changes none of them.
 */
async function appearanceTendencyRecordFor(
  client,
  { breedId, sireId, damId, colorGenotype, phenotype, rng },
) {
  const inherited = Boolean(sireId || damId);
  try {
    if (inherited) {
      const parents = await client.horse.findMany({
        where: { id: { in: [sireId, damId].filter(Boolean) } },
        select: { id: true, appearanceTendencies: true },
      });
      const tendenciesOf = id =>
        (id && parents.find(parent => parent.id === id)?.appearanceTendencies) ?? null;
      return buildInheritedTendencyRecord({
        sireTendencies: tendenciesOf(sireId),
        damTendencies: tendenciesOf(damId),
        rng,
        relatedness: await parentInbreeding(client, sireId, damId),
        colorGenotype,
        phenotype,
      });
    }
    const rows =
      breedId === null || breedId === undefined
        ? []
        : await client.$queryRaw`
            SELECT "breedGeneticProfile" -> 'appearanceTendencyMeans' AS means,
                   "breedGeneticProfile" -> 'booleanModifiersPrevalence' -> 'rabicano' AS rabicano,
                   "breedGeneticProfile" -> 'pigmentPriorScores' AS "pigmentPriorScores",
                   "breedGeneticProfile" -> 'markingBias' AS "markingBias",
                   "breedGeneticProfile" -> 'hairPriorScores' AS "hairPriorScores"
            FROM breeds
            WHERE id = ${breedId}
          `;
    return buildBreedSeedTendencyRecord({
      breedMeans: rows?.[0]?.means ?? null,
      colorGenotype,
      rabicanoPrevalence: rows?.[0]?.rabicano ?? undefined,
      pigmentPriorScores: rows?.[0]?.pigmentPriorScores ?? undefined,
      markingBias: rows?.[0]?.markingBias ?? null,
      phenotype,
      // Equoria-8xxnf.16: the dark hair block, around the breed's sourced hair priors.
      hairPriorScores: rows?.[0]?.hairPriorScores ?? undefined,
      rng,
    });
  } catch (error) {
    return quarantinedTendencyRecord(inherited ? 'inherited' : 'breedSeed', [
      { code: 'lookupFailed', message: String(error?.message ?? error) },
    ]);
  }
}

/**
 * The genes and coat of a new horse whose maker brings none, or only one of the two
 * (Equoria-ennm): whatever is missing is rolled from the breed, and a coat leans toward the
 * parents that are known. The safety net of createHorse, which is the GENERIC creation path:
 * without it any caller that forgets the color genetics makes a horse without a coat.
 */
async function rolledCoat(client, { breedId, sex, sireId, damId, colorGenotype, phenotype }) {
  const genes = colorGenotype ?? null;
  const coat = phenotype ?? null;
  if (genes !== null && coat !== null) {
    return { colorGenotype, phenotype };
  }
  // The breed's breedGeneticProfile via raw SQL because the Prisma DMMF may omit the JSONB column.
  let breedGeneticProfile = null;
  let breedName = null;
  if (breedId !== null && breedId !== undefined) {
    try {
      const breedRows = await client.$queryRaw`
        SELECT name, "breedGeneticProfile"
        FROM breeds
        WHERE id = ${breedId}
      `;
      breedGeneticProfile = breedRows?.[0]?.breedGeneticProfile ?? null;
      // Equoria-41k97: the breed's name decides the sparse mane and tail roll.
      breedName = breedRows?.[0]?.name ?? null;
    } catch (lookupErr) {
      logger.warn(
        `[horseModel.createHorse] Failed to load breedGeneticProfile for breed ${breedId}: ${lookupErr.message}. Falling back to generic defaults.`,
      );
    }
  }
  const newGenes = genes ?? generateGenotype(breedGeneticProfile);
  if (coat !== null) {
    return { colorGenotype: newGenes, phenotype };
  }
  const parents = await coatParentsOf(client, sireId, damId);
  const baseColor = calculateBreedPhenotype(newGenes, breedGeneticProfile, Math.random, parents);
  const markings = generateMarkings(
    breedGeneticProfile,
    baseColor.colorName,
    Math.random,
    newGenes,
    sireId || damId ? undefined : sex,
    breedName,
    parents ? [parents.sire?.phenotype, parents.dam?.phenotype] : undefined, // Equoria-enm04
  );
  return { colorGenotype: newGenes, phenotype: { ...baseColor, ...markings } };
}

/** The hidden records of a new horse's genes and tendencies, fixed at birth, for the same insert. */
async function hiddenAppearanceFields(
  client,
  { breedId, sex, sireId, damId, colorGenotype, phenotype, tendencyRng },
) {
  return {
    // Genetics slice 2: the phased genome is written with the genotype, in this same insert.
    ...(colorGenotype && appearanceGenomeWriteFields(colorGenotype, sex)),
    // Genetics slice 4: the hidden tendencies, fixed at birth, in this same insert.
    appearanceTendencies: await appearanceTendencyRecordFor(client, {
      breedId,
      sireId,
      damId,
      colorGenotype,
      phenotype: phenotype ?? null,
      rng: tendencyRng,
    }),
  };
}

/**
 * Everything about the looks of a new horse without parents, as createHorse stores it: genes,
 * coat, hidden records and, for a breed that has them, the picture of its color. For a seed that
 * inserts its horses itself (Equoria-yew2m), to spread into the same insert.
 *
 * @param {object} client - a Prisma client or transaction client
 * @param {{ breedId: number|null, sex: string }} horse
 */
async function founderAppearanceFields(client, { breedId, sex }) {
  const coat = await rolledCoat(client, { breedId, sex });
  const imageUrl = await chooseCoatImageUrl(client, breedId, coat.phenotype);
  return {
    ...coat,
    ...(await hiddenAppearanceFields(client, { breedId, sex, ...coat })),
    ...(imageUrl && { imageUrl }),
  };
}

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * The four columns of a finished coat, by name: the rest of a birth result (`source`,
 * `fallbackReason`) is no column. A missing part would harm the horse's foals unseen, so
 * it is refused. So is a coat made for the other sex (Equoria-5xoej): its hidden record
 * would never match the horse, and every foal would silently fall back to today's rules.
 */
function finishedCoat(birthAppearance, sex) {
  const { colorGenotype, phenotype, appearanceGenome, appearanceTendencies } =
    birthAppearance ?? {};
  const coat = { colorGenotype, phenotype, appearanceGenome, appearanceTendencies };
  const missing = Object.keys(coat).filter(field => !isPlainObject(coat[field]));
  if (missing.length > 0) {
    throw new Error(`birthAppearance is incomplete: ${missing.join(', ')}`);
  }
  // The record says the sex twice: on itself and, unless quarantined, on its genome.
  const { genome } = appearanceGenome;
  const said = [appearanceGenome.sexChromosomes, ...(genome ? [genome.sexChromosomes] : [])];
  if (said.some(sexChromosomes => sexChromosomes !== sexChromosomesFor(sex))) {
    throw new Error('birthAppearance was made for another sex');
  }
  return coat;
}

/**
 * @param {object} horseData
 * @param {object} [client] - the caller's transaction client, else the global client
 * @param {{ tendencyRng?: () => number, birthAppearance?: object }} [options]
 *   `tendencyRng`: test seam for the tendency draws only.
 *   `birthAppearance`: a finished coat (birthAppearance.mjs), saved as it is instead of any
 *   coat in `horseData` or one made here. Read from the options only, so nothing a request
 *   puts in `horseData` can set it. Nothing passes it before the genetics cutover
 *   (Q-GEN-CUTOVER; Equoria-8xxnf.42).
 */
async function createHorse(horseData, client = prisma, { tendencyRng, birthAppearance } = {}) {
  try {
    const {
      name,
      age,
      breedId,
      breed,
      userId,
      ownerId,
      sex,
      dateOfBirth,
      colorGenotype,
      phenotype,
      imageUrl,
      temperament,
      precision,
      strength,
      speed,
      stamina,
      agility,
      balance,
      intelligence,
      flexibility,
      obedience,
      focus,
      personality,
      totalEarnings,
      sireId,
      damId,
      breederId,
      studStatus,
      studFee,
      lastBredDate,
      forSale,
      salePrice,
      healthStatus,
      lastVettedDate,
      lastFedDate,
      hungerSince,
      tack,
      gaitScores,
      disciplineScores,
    } = horseData;

    // Validate required fields
    if (!name) {
      throw new Error('Horse name is required');
    }
    if (age === undefined || age === null) {
      throw new Error('Horse age is required');
    }
    if (!breedId && !breed) {
      throw new Error('Either breedId or breed connection is required');
    } // Prepare breed relationship
    let breedRelation = {};
    if (breed && typeof breed === 'object' && breed.connect) {
      // Handle Prisma relation format: { connect: { id: 1 } }
      breedRelation = { breed };
    } else if (breedId) {
      // Handle direct breedId using relationship
      breedRelation = { breed: { connect: { id: breedId } } };
    } else if (breed && typeof breed === 'number') {
      // Handle case where breed is passed as a number (treat as breedId)
      breedRelation = { breed: { connect: { id: breed } } };
    } else {
      throw new Error(
        'Invalid breed format. Use breedId (number) or breed: { connect: { id: number } }',
      );
    } // Prepare user relationship if provided
    let userRelation = {};
    const ownerIdToUse = ownerId || userId; // Accept either parameter name for backward compatibility
    if (ownerIdToUse) {
      // Use relation format (cannot set both scalar and relation)
      userRelation = {
        user: { connect: { id: ownerIdToUse } },
      };
    }

    // Set default conformation scores (1-100 scale, default 20 for store/legacy horses)
    const defaultConformationScores = {
      head: 20,
      neck: 20,
      shoulders: 20,
      back: 20,
      legs: 20,
      hooves: 20,
      topline: 20,
      hindquarters: 20,
      overallConformation: 20,
    };

    // Use epigenetic modifiers as supplied by the caller. createHorse is the
    // GENERIC creation path; it does NOT roll at-birth epigenetic traits.
    // At-birth trait assignment lives exclusively in the live foaling path
    // (`foalingService.createFoalFromPregnancy()` → `applyEpigeneticTraitsAtBirth`
    // in `modules/traits/services/applyEpigeneticTraitsAtBirth.mjs`), which passes the resolved
    // modifiers down to createHorse. The former horseModel fallback (Impl B,
    // `utils/atBirthTraits.mjs`) was removed per review decision B1
    // (Equoria-313oc): it used an incorrect trait vocabulary
    // (hardy/well_bred/inbred), most of whose traits had no traitEffects entry,
    // and its presence created a "flag lapse" trust landmine.
    const epigeneticModifiers = horseData.epigeneticModifiers || {
      positive: [],
      negative: [],
      hidden: [],
    };

    const birthCoat = birthAppearance === undefined ? null : finishedCoat(birthAppearance, sex);

    const resolvedBreedId = breedIdOf(breedId, breed);
    const { colorGenotype: resolvedColorGenotype, phenotype: resolvedPhenotype } =
      birthCoat ??
      (await rolledCoat(client, {
        breedId: resolvedBreedId,
        sex,
        sireId,
        damId,
        colorGenotype,
        phenotype,
      }));

    const rolled = await breedRolledTemperamentAndGaits(
      client,
      resolvedBreedId ?? Number(breedId),
      temperament,
      gaitScores,
    );

    const resolvedImageUrl = await chooseCoatImageUrl(
      client,
      resolvedBreedId,
      resolvedPhenotype,
      imageUrl,
    );

    const hiddenAppearance =
      birthCoat ??
      (await hiddenAppearanceFields(client, {
        breedId: resolvedBreedId,
        sex,
        sireId,
        damId,
        colorGenotype: resolvedColorGenotype,
        phenotype: resolvedPhenotype,
        tendencyRng,
      }));

    // Create horse on `client` — caller's tx if passed, else global prisma (Equoria-gumnp).
    const horse = await client.horse.create({
      data: {
        name,
        age,
        ...breedRelation,
        ...userRelation,
        ...(sex && { sex }),
        ...(dateOfBirth && { dateOfBirth: new Date(dateOfBirth) }),
        ...(resolvedColorGenotype && { colorGenotype: resolvedColorGenotype }),
        ...hiddenAppearance,
        // The phenotype carries the horse's only stored shade (Equoria-u7xr5.3, ruling 2026-12-03 #2).
        ...(resolvedPhenotype && { phenotype: resolvedPhenotype }),
        ...(resolvedImageUrl && { imageUrl: resolvedImageUrl }),
        temperament: rolled.temperament,
        ...(precision !== undefined && { precision }),
        ...(strength !== undefined && { strength }),
        ...(speed !== undefined && { speed }),
        ...(stamina !== undefined && { stamina }),
        ...(agility !== undefined && { agility }),
        ...(balance !== undefined && { balance }),
        // The ten stats only (CHAT-1208-TEN-STAT, Equoria-10u77.2): a retired boldness or
        // endurance value in horseData is ignored, never written.
        ...(intelligence !== undefined && { intelligence }),
        ...(flexibility !== undefined && { flexibility }),
        ...(obedience !== undefined && { obedience }),
        ...(focus !== undefined && { focus }),
        ...(personality && { personality }),
        ...(totalEarnings !== undefined && { totalEarnings }),
        ...(sireId && { sire: { connect: { id: sireId } } }),
        ...(damId && { dam: { connect: { id: damId } } }),
        // Who bred a foal, stored at its birth and never changed or shown (Equoria-xx1rz).
        ...(breederId && { breeder: { connect: { id: breederId } } }),
        ...(studStatus && { studStatus }),
        ...(studFee !== undefined && { studFee }),
        ...(lastBredDate && { lastBredDate: new Date(lastBredDate) }),
        ...(forSale !== undefined && { forSale }),
        ...(salePrice !== undefined && { salePrice }),
        ...(healthStatus && { healthStatus }),
        ...(lastVettedDate && { lastVettedDate: new Date(lastVettedDate) }),
        // Null is "never vetted" (Equoria-oyled); left out, the column default is today.
        ...(lastVettedDate === null && { lastVettedDate }),
        // A foal is born with its mare's hunger (Equoria-w4ivy).
        ...(lastFedDate && { lastFedDate: new Date(lastFedDate) }),
        ...(hungerSince && { hungerSince: new Date(hungerSince) }),
        ...(tack && { tack }),
        epigeneticModifiers,
        conformationScores: validateConformationScores(
          horseData.conformationScores || defaultConformationScores,
        ),
        gaitScores: validateGaitScores(rolled.gaitScores),
        // Birth discipline +5 (Equoria-tl5l8): see services/birthDiscipline.mjs.
        ...(disciplineScores && { disciplineScores }),
      },
      // Equoria-q4uem.7: the owner's user row (password hash, MFA secret) is
      // never loaded; no caller reads it.
      include: {
        breed: true,
      },
    });

    logger.info(
      `[horseModel.createHorse] Successfully created horse: ${horse.name} (ID: ${horse.id})`,
    );
    return horse;
  } catch (error) {
    logger.error('[horseModel.createHorse] Database error: %o', error);
    throw new Error(`Database error in createHorse: ${error.message}`, { cause: error });
  }
}

export { createHorse, founderAppearanceFields };
