/**
 * align-appearance-shades.mjs
 *
 * Genetics Equoria-8xxnf.40: makes an older horse's hidden shade match the coat
 * it already shows, once, at the genetics switch-over. Until then nothing in the
 * game reads the result. Run by the orchestrator after the genome, tendency,
 * pigment, markings and hair scripts and before draw-existing-horse-curls.mjs.
 * NEVER after the switch-over: a later run could change a coat a player has
 * already seen. The bead that removes the one-time scripts deletes this one too.
 *
 * Which horses are wrong is decided by reading their hidden values back, not by
 * where those came from, so foals and starting horses are treated alike and a
 * second run finds nothing. Three things are compared with the coat:
 *
 *   - Pigment: a shade name bounds the axis it states (legacyPigmentEvidence).
 *     A wrong block is drawn again around the breed's averages inside those
 *     bounds. A coat that states no bound, a grey for example, is never wrong.
 *   - Black spread: a coat named "Wild ..." belongs in the wild bay band, any
 *     other in the band of its own Agouti pair. A horse without one is skipped.
 *   - Sooty, pangare, flaxen: on the side of the expression score the coat
 *     shows, only where the breed's average is `derived`. A foal's new value is
 *     drawn around its parents' average, any other horse's around its breed's.
 *
 *   - A new value that still does not fit is not written: the horse is listed.
 *     So is a horse whose record or pigment block is missing, quarantined or
 *     unreadable, and one that changed while the script ran.
 *   - Only `appearanceTendencies` is written, and in it only what was wrong;
 *     blocks this code cannot read are kept as stored. Each write is one
 *     id-scoped UPDATE in a transaction, guarded by everything it was made from.
 *
 * The seed: this code is public and a draw follows from the horse's number, so
 * `--seed=<text>` makes it secret. Use the SAME long random text for every
 * appearance script on one database, rehearsal included. Keep it in the vault,
 * never on a bead. No script prints it.
 *
 * Usage (DATABASE_URL picks the database; without it, backend/.env, which is
 * the live game database: only the orchestrator runs --apply there):
 *   node backend/scripts/align-appearance-shades.mjs --seed=<text>          # dry run
 *   node backend/scripts/align-appearance-shades.mjs --seed=<text> --apply --confirm-database=<name>
 *
 * Prints counts and horse ids, and for --apply the target database's host and
 * name: never credentials, the seed, a value or a gene. Exits with 1 when a
 * write failed or a horse is listed.
 */

import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import { seededPigmentRandom } from '../modules/horses/services/appearancePigmentModel.mjs';
import {
  buildNamedPigmentBlock,
  legacyPigmentEvidence,
  realizedPigmentScoresOf,
} from '../modules/horses/services/appearancePigmentRecord.mjs';
import {
  agoutiBandOf,
  drawTendencyAround,
  legacyAgoutiAnchorAllele,
  legacyAgoutiAnchors,
  legacyAgoutiBands,
  seededTendencyRandom,
  tendencyExpressionScore,
} from '../modules/horses/services/appearanceTendencyModel.mjs';
import {
  drawShownModifier,
  legacySeedEvidence,
  readAppearanceTendencyRecord,
  readBreedTendencyMeans,
  withFlaggedTendencies,
} from '../modules/horses/services/appearanceTendencyRecord.mjs';
import {
  requireSeed,
  seededHorseId,
  seededRunConfirmation,
} from './backfill-appearance-pigment.mjs';

const shownTraits = ['sooty', 'pangare', 'flaxen'];
const problemLists = [
  'missingIds',
  'quarantinedIds',
  'unreadableIds',
  'unreachableIds',
  'changedDuringRunIds',
  'failedIds',
];

function emptySummary(apply) {
  return {
    mode: apply ? 'apply' : 'dryRun',
    scanned: 0,
    alreadyFits: 0,
    toWrite: 0,
    corrected: { pigment: 0, blackBand: 0, sooty: 0, pangare: 0, flaxen: 0 },
    written: 0,
    ...Object.fromEntries(problemLists.map(list => [list, []])),
  };
}

/** True when a write failed or a horse was listed: the command exits with 1. */
export function needsAttention(summary) {
  return problemLists.some(list => summary[list].length > 0);
}

const parsed = text => (text === null || text === undefined ? null : JSON.parse(text));

/** The black-spread band the coat shows, or null for a horse with no such gene. */
function shownBlackBand({ colorGenotype, phenotype }) {
  const band = legacyAgoutiAnchorAllele(colorGenotype);
  const isNamedWild =
    typeof phenotype?.colorName === 'string' && phenotype.colorName.startsWith('Wild');
  return band && isNamedWild ? 'A+' : band;
}

/** The parts of a record that disagree with the coat, by the names in `corrected`. */
function wrongParts({ values, pigment }, coat) {
  const wrong = [];
  const scores = realizedPigmentScoresOf(pigment);
  const bounds = Object.entries(legacyPigmentEvidence(coat).bounds);
  const fits = ([axis, [low, high]]) =>
    scores !== null && scores[axis] >= low && scores[axis] <= high;
  if (!bounds.every(fits)) {
    wrong.push('pigment');
  }
  const band = shownBlackBand(coat);
  if (band && agoutiBandOf(values.bayBlackDistribution) !== band) {
    wrong.push('blackBand');
  }
  const evidence = legacySeedEvidence(coat);
  for (const trait of shownTraits) {
    const isHigh = values[trait] >= tendencyExpressionScore;
    if (
      coat.breedMeans?.[trait].status === 'derived' &&
      evidence[trait] !== 'none' &&
      isHigh !== (evidence[trait] === 'upper')
    ) {
      wrong.push(trait);
    }
  }
  return wrong;
}

/** The parents' stored records, read now (a parent may have been corrected earlier in this run). */
async function readParentRecords(client, { sireId, damId }) {
  if (!Number.isInteger(sireId) || !Number.isInteger(damId)) {
    return null;
  }
  const rows = await client.$queryRaw`
    SELECT id AS "parentId", "appearanceTendencies"::text AS "tendenciesText"
    FROM horses WHERE id = ANY(${[sireId, damId]}::int[])
  `;
  const recordOf = id => parsed(rows.find(row => row.parentId === id)?.tendenciesText);
  const parents = { sireTendencies: recordOf(sireId), damTendencies: recordOf(damId) };
  return Object.values(parents).every(
    record => readAppearanceTendencyRecord(record).state === 'current',
  )
    ? parents
    : null;
}

/** New sooty, pangare and flaxen values for the wrong ones among them. */
async function redrawShownTraits(client, horse, record, coat, wrong, drawId) {
  const traits = shownTraits.filter(trait => wrong.includes(trait));
  if (traits.length === 0) {
    return {};
  }
  const { breedMeans, phenotype } = coat;
  const parents = await readParentRecords(client, horse);
  if (parents) {
    const rng = seededTendencyRandom(drawId, 'shadeAlign');
    const { values } = withFlaggedTendencies(record, { ...parents, phenotype, breedMeans, rng });
    return Object.fromEntries(traits.map(trait => [trait, values[trait]]));
  }
  const evidence = legacySeedEvidence(coat);
  return Object.fromEntries(
    traits.map(trait => [
      trait,
      drawShownModifier(
        breedMeans[trait],
        evidence[trait],
        seededTendencyRandom(drawId, `shadeAlign:${trait}`),
      ),
    ]),
  );
}

function redrawBlackSpread(coat, drawId) {
  const band = shownBlackBand(coat);
  const [low, high] = legacyAgoutiBands[band];
  const rng = seededTendencyRandom(drawId, 'shadeAlign:bayBlackDistribution');
  return drawTendencyAround(legacyAgoutiAnchors[band], rng, { low, high });
}

/** The stored record with every wrong part drawn again. */
async function redrawn(client, horse, record, coat, wrong, seed) {
  const drawId = seededHorseId(seed, horse.id);
  const next = {
    ...record,
    values: {
      ...record.values,
      ...(await redrawShownTraits(client, horse, record, coat, wrong, drawId)),
    },
  };
  if (wrong.includes('blackBand')) {
    next.values.bayBlackDistribution = redrawBlackSpread(coat, drawId);
  }
  if (wrong.includes('pigment')) {
    next.pigment = buildNamedPigmentBlock({
      phenotype: coat.phenotype,
      rabicanoPrevalence: coat.rabicanoPrevalence,
      pigmentPriorScores: coat.pigmentPriorScores,
      rng: seededPigmentRandom(drawId, 'shadeAlign'),
    });
  }
  return next;
}

/** A part that still does not fit goes back to what is stored. */
function withoutUnfitParts(next, stored, unfit) {
  const values = { ...next.values };
  for (const part of unfit.filter(name => name !== 'pigment')) {
    const trait = part === 'blackBand' ? 'bayBlackDistribution' : part;
    values[trait] = stored.values[trait];
  }
  return { ...next, values, pigment: unfit.includes('pigment') ? stored.pigment : next.pigment };
}

/** Why a horse cannot be corrected here (the list it goes on), or null. */
function blockedList(read) {
  if (read.state !== 'current') {
    return `${read.state}Ids`;
  }
  if (read.ignoredPigment) {
    return 'unreadableIds';
  }
  const status = read.record.pigment?.status ?? 'missing';
  return status === 'current' ? null : `${status}Ids`;
}

/** Plan one horse: the record to write, or null when nothing is written. */
async function planHorse(client, horse, seed, summary) {
  const record = parsed(horse.tendenciesText);
  const blocked = blockedList(readAppearanceTendencyRecord(record));
  if (blocked) {
    summary[blocked].push(horse.id);
    return null;
  }
  const [breedMeans, rabicano, pigmentPriorScores] = parsed(horse.breedDataText) ?? [];
  const coat = {
    colorGenotype: parsed(horse.genotypeText),
    phenotype: parsed(horse.phenotypeText),
    breedMeans: readBreedTendencyMeans(breedMeans).values === null ? null : breedMeans,
    rabicanoPrevalence: rabicano ?? undefined,
    pigmentPriorScores: pigmentPriorScores ?? undefined,
  };
  const wrong = wrongParts(record, coat);
  if (wrong.length === 0) {
    summary.alreadyFits++;
    return null;
  }
  const next = await redrawn(client, horse, record, coat, wrong, seed);
  const unfit = wrongParts(next, coat);
  if (unfit.length > 0) {
    summary.unreachableIds.push(horse.id);
  }
  const fixed = wrong.filter(part => !unfit.includes(part));
  if (fixed.length === 0) {
    return null;
  }
  fixed.forEach(part => summary.corrected[part]++);
  summary.toWrite++;
  return withoutUnfitParts(next, record, unfit);
}

function writeRecord(client, horse, record) {
  // jsonb is compared as its canonical text, so a horse changed since the read never matches.
  return client.$executeRaw`
    UPDATE horses
    SET "appearanceTendencies" = ${JSON.stringify(record)}::jsonb
    WHERE id = ${horse.id}
      AND "appearanceTendencies"::text = ${horse.tendenciesText}::text
      AND phenotype::text IS NOT DISTINCT FROM ${horse.phenotypeText}::text
      AND "colorGenotype"::text IS NOT DISTINCT FROM ${horse.genotypeText}::text
      AND "sireId" IS NOT DISTINCT FROM ${horse.sireId}::int
      AND "damId" IS NOT DISTINCT FROM ${horse.damId}::int
      AND (SELECT jsonb_build_array(
                    b."breedGeneticProfile" -> 'appearanceTendencyMeans',
                    b."breedGeneticProfile" -> 'booleanModifiersPrevalence' -> 'rabicano',
                    b."breedGeneticProfile" -> 'pigmentPriorScores')::text
             FROM breeds b WHERE b.id = horses."breedId")
          IS NOT DISTINCT FROM ${horse.breedDataText}::text
  `;
}

function readBatch(client, afterId, batchSize, horseIds) {
  const everyHorse = !Array.isArray(horseIds);
  return client.$queryRaw`
    SELECT h.id, h."sireId", h."damId",
           h."colorGenotype"::text AS "genotypeText",
           h.phenotype::text AS "phenotypeText",
           h."appearanceTendencies"::text AS "tendenciesText",
           (SELECT jsonb_build_array(
                     b."breedGeneticProfile" -> 'appearanceTendencyMeans',
                     b."breedGeneticProfile" -> 'booleanModifiersPrevalence' -> 'rabicano',
                     b."breedGeneticProfile" -> 'pigmentPriorScores')::text
              FROM breeds b WHERE b.id = h."breedId") AS "breedDataText"
    FROM horses h
    WHERE h.id > ${afterId}
      AND (${everyHorse}::boolean OR h.id = ANY(${everyHorse ? [] : horseIds}::int[]))
    ORDER BY h.id LIMIT ${batchSize}
  `;
}

/**
 * @param {{ seed: string, client?: object, apply?: boolean, batchSize?: number,
 *   horseIds?: number[]|null, log?: (msg: string) => void }} options
 *   `horseIds` limits the run to those horses (tests)
 * @returns {Promise<object>} the summary
 */
export async function alignAppearanceShades({
  seed,
  client = prisma,
  apply = false,
  batchSize = 200,
  horseIds = null,
  log = console.log,
}) {
  requireSeed(seed, 'alignAppearanceShades');
  const summary = emptySummary(apply);
  let afterId = 0;
  for (;;) {
    const horses = await readBatch(client, afterId, batchSize, horseIds);
    if (horses.length === 0) {
      break;
    }
    afterId = horses[horses.length - 1].id;
    for (const horse of horses) {
      summary.scanned++;
      const record = await planHorse(client, horse, seed, summary);
      if (record === null || !apply) {
        continue;
      }
      try {
        const changed = await client.$transaction(tx => writeRecord(tx, horse, record));
        if (changed === 0) {
          summary.changedDuringRunIds.push(horse.id);
        } else {
          summary.written++;
        }
      } catch (error) {
        summary.failedIds.push(horse.id);
        log(`horse ${horse.id}: write failed (${error.code ?? error.name})`);
      }
    }
  }
  log(JSON.stringify(summary, null, 2));
  return summary;
}

async function main() {
  const { ok, apply, seed, message } = seededRunConfirmation({
    argv: process.argv.slice(2),
    databaseUrl: process.env.DATABASE_URL,
  });
  console.log(message);
  try {
    if (!ok || needsAttention(await alignAppearanceShades({ seed, apply }))) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    console.error(`align-appearance-shades failed: ${error.code ?? error.name}`);
    process.exit(1);
  });
}
