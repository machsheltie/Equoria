/**
 * align-appearance-shades.mjs
 *
 * Genetics Equoria-8xxnf.40: makes an older horse's hidden shade match the coat
 * it already shows, once, at the genetics switch-over. Until then nothing in the
 * game reads the result. Run by the orchestrator after the genome, tendency,
 * pigment, markings and hair scripts and before draw-existing-horse-curls.mjs.
 * After the switch-over only once, straight after the deploy, for horses born
 * during it, and later only for horses born by today's rules: both times with
 * `--ids`, never the whole herd. Any other later run could change a coat a player
 * has already seen. The bead that removes the one-time scripts deletes this one too.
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
 *     The parents count as they are once THEY are corrected, worked out from the
 *     seed whether or not that is written yet. So a dry run plans what a real
 *     run stores, a stopped run can be repeated, and the order of the horse
 *     numbers does not matter.
 *
 *   - A new value that still does not fit is not written: the horse is listed.
 *     So is a horse whose record or pigment block is missing, quarantined or
 *     unreadable, one that changed while the script ran, and one that is its own
 *     ancestor and needs its parents for the correction.
 *   - Only `appearanceTendencies` is written, and in it only what was wrong;
 *     blocks this code cannot read are kept as stored. Each write is one
 *     id-scoped UPDATE in a transaction, guarded by everything of the horse's own
 *     and its breed's that it was made from. A foal's parents' records are read
 *     but NOT guarded: one changed by something else during the run is not noticed.
 *   - `writtenIds` names every horse written, also when the run stops halfway.
 *     Keep it: with the snapshot taken just before this script it is the only way
 *     back for a hidden record.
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
 * Either with `--ids=12,15` for those horses only. An empty or unreadable list, or
 * an unknown option, is refused: it is never read as "all".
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
  'pedigreeLoopIds',
  'changedDuringRunIds',
  'failedIds',
];

const largestId = 2147483647;

function emptySummary(apply) {
  return {
    mode: apply ? 'apply' : 'dryRun',
    scanned: 0,
    alreadyFits: 0,
    toWrite: 0,
    corrected: { pigment: 0, blackBand: 0, sooty: 0, pangare: 0, flaxen: 0 },
    written: 0,
    writtenIds: [],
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

const hasBothParents = ({ sireId, damId }) => Number.isInteger(sireId) && Number.isInteger(damId);

/** True when the horse is its own ancestor, whatever the hidden records say (UNION ends the loop). */
async function isOwnAncestor(client, horseId) {
  const [{ isLooped }] = await client.$queryRaw`
    WITH RECURSIVE ancestors(id) AS (
      SELECT parent.id FROM horses h
      CROSS JOIN LATERAL (VALUES (h."sireId"), (h."damId")) AS parent(id)
      WHERE h.id = ${horseId} AND parent.id IS NOT NULL
      UNION
      SELECT parent.id FROM ancestors a
      JOIN horses h ON h.id = a.id
      CROSS JOIN LATERAL (VALUES (h."sireId"), (h."damId")) AS parent(id)
      WHERE parent.id IS NOT NULL
    )
    SELECT EXISTS (SELECT 1 FROM ancestors WHERE id = ${horseId}) AS "isLooped"
  `;
  return isLooped;
}

/**
 * Both parents' records as this script leaves them, or null when either has none.
 * A parent still to be corrected is planned here, its own parents first. That ends:
 * a horse in a parent loop never asks for its parents. `family` holds the ancestors
 * of one horse already planned, so an inbred pedigree is not walked twice.
 */
async function correctedParentRecords(client, { sireId, damId }, seed, family) {
  const missing = [sireId, damId].filter(id => !family.has(id));
  const rows = missing.length > 0 ? await readBatch(client, 0, missing.length, missing) : [];
  for (const row of rows) {
    // The sire's own family may have held the dam.
    if (!family.has(row.id)) {
      const { record } = await planOf(client, row, seed, family);
      family.set(row.id, record ?? parsed(row.tendenciesText));
    }
  }
  const parents = { sireTendencies: family.get(sireId), damTendencies: family.get(damId) };
  return Object.values(parents).every(
    record => readAppearanceTendencyRecord(record).state === 'current',
  )
    ? parents
    : null;
}

/** New sooty, pangare and flaxen values for the wrong ones among them. */
function redrawShownTraits(parents, record, coat, wrong, drawId) {
  const traits = shownTraits.filter(trait => wrong.includes(trait));
  if (traits.length === 0) {
    return {};
  }
  const { breedMeans, phenotype } = coat;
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
function redrawn(parents, record, coat, wrong, drawId) {
  const next = {
    ...record,
    values: {
      ...record.values,
      ...redrawShownTraits(parents, record, coat, wrong, drawId),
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

/**
 * What the seed makes of one horse, the same before and after its parents are written.
 * @returns {Promise<{ lists: string[], corrected: string[], record: object|null }>} the
 *   lists it goes on, the parts put right, and the record to write (null: nothing to write)
 */
async function planOf(client, horse, seed, family) {
  const record = parsed(horse.tendenciesText);
  const blocked = blockedList(readAppearanceTendencyRecord(record));
  if (blocked) {
    return { lists: [blocked], corrected: [], record: null };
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
    return { lists: [], corrected: [], record: null };
  }
  let parents = null;
  if (hasBothParents(horse) && wrong.some(part => shownTraits.includes(part))) {
    if (await isOwnAncestor(client, horse.id)) {
      return { lists: ['pedigreeLoopIds'], corrected: [], record: null };
    }
    parents = await correctedParentRecords(client, horse, seed, family);
  }
  const next = redrawn(parents, record, coat, wrong, seededHorseId(seed, horse.id));
  const unfit = wrongParts(next, coat);
  const corrected = wrong.filter(part => !unfit.includes(part));
  return {
    lists: unfit.length > 0 ? ['unreachableIds'] : [],
    corrected,
    record: corrected.length > 0 ? withoutUnfitParts(next, record, unfit) : null,
  };
}

/** Plan and count one horse: the record to write, or null when nothing is written. */
async function planHorse(client, horse, seed, summary) {
  const { lists, corrected, record } = await planOf(client, horse, seed, new Map());
  lists.forEach(list => summary[list].push(horse.id));
  corrected.forEach(part => summary.corrected[part]++);
  if (record !== null) {
    summary.toWrite++;
  } else if (lists.length === 0) {
    summary.alreadyFits++;
  }
  return record;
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

/** Goes through the horses by number and keeps `summary` up to date after each one. */
async function alignHorses({ seed, client, apply, batchSize, horseIds, onPlan, log }, summary) {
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
      if (record === null) {
        continue;
      }
      onPlan(horse.id, record);
      if (!apply) {
        continue;
      }
      try {
        const changed = await client.$transaction(tx => writeRecord(tx, horse, record));
        if (changed === 0) {
          summary.changedDuringRunIds.push(horse.id);
        } else {
          summary.written++;
          summary.writtenIds.push(horse.id);
        }
      } catch (error) {
        summary.failedIds.push(horse.id);
        log(`horse ${horse.id}: write failed (${error.code ?? error.name})`);
      }
    }
  }
}

/**
 * @param {{ seed: string, client?: object, apply?: boolean, batchSize?: number,
 *   horseIds?: number[]|null, onPlan?: (horseId: number, record: object) => void,
 *   log?: (msg: string) => void }} options
 *   `horseIds` limits the run to those horses, `onPlan` sees every planned record (tests)
 * @returns {Promise<object>} the summary
 */
export async function alignAppearanceShades({
  seed,
  client = prisma,
  apply = false,
  batchSize = 200,
  horseIds = null,
  onPlan = () => {},
  log = console.log,
}) {
  requireSeed(seed, 'alignAppearanceShades');
  const summary = emptySummary(apply);
  try {
    await alignHorses({ seed, client, apply, batchSize, horseIds, onPlan, log }, summary);
  } catch (error) {
    // The horses already written stay written, so their list must not be lost.
    log('Stopped before the end. Until then:');
    log(JSON.stringify(summary, null, 2));
    throw error;
  }
  log(JSON.stringify(summary, null, 2));
  return summary;
}

/**
 * The horses `--ids=12,15` names, or null without that option (the whole herd).
 * Anything it cannot read, an unknown option included, is a refusal, so a slip never
 * turns into a run over every horse. The refusal quotes nothing: it could be the seed.
 * @returns {{ horseIds?: number[]|null, refusal?: string }}
 */
function horseIdsFrom(argv) {
  const known = arg => arg === '--apply' || /^--(seed|confirm-database|ids)=/.test(arg);
  const lists = argv.filter(arg => arg.startsWith('--ids='));
  if (!argv.every(known) || lists.length > 1) {
    return { refusal: 'Refusing: an option is unknown, or --ids is given twice.' };
  }
  if (lists.length === 0) {
    return { horseIds: null };
  }
  const texts = lists[0].slice('--ids='.length).split(',');
  if (!texts.every(text => /^[1-9]\d*$/.test(text) && Number(text) <= largestId)) {
    return { refusal: 'Refusing: --ids takes horse numbers, like --ids=12,15.' };
  }
  return { horseIds: texts.map(Number) };
}

async function main() {
  const argv = process.argv.slice(2);
  const { horseIds, refusal } = horseIdsFrom(argv);
  if (refusal) {
    console.log(refusal);
    process.exitCode = 1;
    return;
  }
  const { ok, apply, seed, message } = seededRunConfirmation({
    argv,
    databaseUrl: process.env.DATABASE_URL,
  });
  console.log(message);
  try {
    if (!ok || needsAttention(await alignAppearanceShades({ seed, apply, horseIds }))) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    console.error(`align-appearance-shades failed: ${error.code ?? error.name}`);
    // Not process.exit: that could cut off the printed list of written horses.
    process.exitCode = 1;
  });
}
