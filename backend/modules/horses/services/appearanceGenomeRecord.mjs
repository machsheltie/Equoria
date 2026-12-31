/**
 * appearanceGenomeRecord.mjs
 *
 * The stored appearance-genome record (genetics master spec §17, Equoria-8xxnf
 * slice 2, owner ruling q396): `Horse.appearanceGenome` holds the phased genome
 * converted from `Horse.colorGenotype`, which stays the game's live colour
 * source. Nothing in the game reads the record yet, and no player ever receives
 * it (publicGenotypeView.mjs drops it from every response).
 *
 * This file is the one owner of that JSON value:
 *   - `buildAppearanceGenomeRecord` converts a legacy genotype. It never throws.
 *     A genotype that cannot be converted, whose genome fails validation, or
 *     that does not survive the trip back to the legacy shape and forward
 *     again, becomes a `quarantined` record with no genome and the reasons in
 *     `problems`; the horse's `colorGenotype` is never changed.
 *   - `readAppearanceGenomeRecord` checks a stored value before anyone uses it:
 *     `missing`, `unreadable`, `stale` (built from a different genotype or
 *     sex), `quarantined`, or `current`. A genome that disagrees with the
 *     horse's genotype about brindle is `unreadable` (Equoria-cnrz2).
 *   - `appearanceGenomeWriteFields` is what every write of `colorGenotype`
 *     spreads into the same Prisma write, so both columns change together.
 *   - `buildGenomeNativeRecord` (Equoria-8xxnf.11) stores a genome that is
 *     its own source: a generated founder or a bred foal. Its legacy
 *     `colorGenotype` is a projection, verified by converting it forward again
 *     (only phase, which legacy cannot spell, may be dropped). The record's
 *     fingerprint is the projection's, so it reads `current` only beside that
 *     exact colorGenotype. The curl genes change hair and Tiger Eye changes the
 *     eyes, not the colour, so the projection leaves them out and the record
 *     keeps them (Equoria-aferp, Equoria-zmlf9). Dark until the cutover
 *     (Q-GEN-CUTOVER).
 *
 * Pure: no database access.
 */

import { createHash } from 'node:crypto';
import { canonicalizeHorseSexOrNull } from '../../../../packages/database/horseSexCanonical.mjs';
import { validateAppearanceGenome } from './appearanceGenome.mjs';
import {
  fromLegacyColorGenotype,
  toLegacyColorGenotype,
} from './legacyColorGenotypeConversion.mjs';
import { canonicalAllelePair } from './allelePairRules.mjs';

export const appearanceGenomeRecordVersion = 1;

const statuses = new Set(['converted', 'quarantined', 'genomeNative']);
const nativeProvenance = new Set(['founderGenerated', 'inherited']);
/** Statuses whose record holds a genome that readers may use. */
const genomeStatuses = new Set(['converted', 'genomeNative']);
/**
 * Genes only the genome holds. The old colour record has no place for them and
 * loses no colour without them: the curls change hair (Equoria-aferp), and the
 * game gives Tiger Eye no effect but on the iris (Equoria-zmlf9). The live game
 * never sees them.
 */
const genomeOnlyVariantIds = new Set(['CURLY_KRT25', 'CURLY_SP6', 'SLC24A5_TE1', 'SLC24A5_TE2']);
const brindleVariantId = 'MBTPS2_BR1';
const sexValues = new Set(['XX', 'XY', 'UNKNOWN']);
const xxSexes = new Set(['Mare', 'Filly']);
const xySexes = new Set(['Stallion', 'Colt']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Canonical JSON: object keys sorted at every depth, array order kept. */
function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * The same as canonicalJson, but array order is ignored too. Used only to
 * compare two conversions of one horse, where call and observation order
 * follows the legacy key order and means nothing.
 */
function orderFreeJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(orderFreeJson).sort().join(',')}]`;
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys.map(k => `${JSON.stringify(k)}:${orderFreeJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * @param {unknown} sex - Horse.sex
 * @returns {'XX'|'XY'|'UNKNOWN'}
 */
export function sexChromosomesFor(sex) {
  let canonical;
  try {
    canonical = canonicalizeHorseSexOrNull(sex);
  } catch {
    // Not one of the game's four sexes: the chromosomes are unknown.
    return 'UNKNOWN';
  }
  if (xxSexes.has(canonical)) {
    return 'XX';
  }
  return xySexes.has(canonical) ? 'XY' : 'UNKNOWN';
}

/**
 * SHA-256 of the genotype's canonical JSON, so a record can tell whether it
 * was built from the genotype the horse has now.
 *
 * @param {unknown} colorGenotype
 * @returns {string} 64 hex characters
 */
export function legacyGenotypeFingerprint(colorGenotype) {
  return createHash('sha256').update(canonicalJson(colorGenotype)).digest('hex');
}

function quarantined(base, problems) {
  return {
    ...base,
    status: 'quarantined',
    genome: null,
    unresolved: [],
    reconciliations: [],
    problems,
  };
}

/** Problems with converting the genome back and forward again; empty when nothing is lost. */
function roundTripProblems(genome, sexChromosomes) {
  const back = toLegacyColorGenotype(genome);
  if (back.loss.length > 0) {
    return [{ code: 'roundTripLoss', loss: back.loss }];
  }
  const again = fromLegacyColorGenotype(back.genotype, { sexChromosomes }).genome;
  return orderFreeJson(again) === orderFreeJson(genome) ? [] : [{ code: 'roundTripMismatch' }];
}

/**
 * @param {unknown} colorGenotype - Horse.colorGenotype
 * @param {unknown} sex - Horse.sex
 * @returns {object|null} the record, or null when the horse has no genotype
 */
export function buildAppearanceGenomeRecord(colorGenotype, sex) {
  if (colorGenotype === null || colorGenotype === undefined) {
    return null;
  }
  const sexChromosomes = sexChromosomesFor(sex);
  const base = {
    recordVersion: appearanceGenomeRecordVersion,
    sourceFingerprint: legacyGenotypeFingerprint(colorGenotype),
    sexChromosomes,
  };
  try {
    const { genome, unresolved, reconciliations } = fromLegacyColorGenotype(colorGenotype, {
      sexChromosomes,
    });
    const { valid, errors } = validateAppearanceGenome(genome);
    if (!valid) {
      return quarantined(base, [{ code: 'invalidGenome', errors }]);
    }
    const lost = roundTripProblems(genome, sexChromosomes);
    if (lost.length > 0) {
      return quarantined(base, lost);
    }
    return { ...base, status: 'converted', genome, unresolved, reconciliations, problems: [] };
  } catch (error) {
    return quarantined(base, [
      { code: 'conversionFailed', message: String(error?.message ?? error) },
    ]);
  }
}

/**
 * The Prisma data fields to spread into every write that sets `colorGenotype`.
 *
 * @param {unknown} colorGenotype
 * @param {unknown} sex
 * @returns {{ appearanceGenome?: object }}
 */
export function appearanceGenomeWriteFields(colorGenotype, sex) {
  const record = buildAppearanceGenomeRecord(colorGenotype, sex);
  return record === null ? {} : { appearanceGenome: record };
}

function shapeProblems(stored) {
  if (!isPlainObject(stored)) {
    return [{ code: 'notAnObject' }];
  }
  const problems = [];
  if (stored.recordVersion !== appearanceGenomeRecordVersion) {
    problems.push({ code: 'wrongRecordVersion' });
  }
  if (!statuses.has(stored.status)) {
    problems.push({ code: 'unknownStatus' });
  }
  if (typeof stored.sourceFingerprint !== 'string') {
    problems.push({ code: 'missingFingerprint' });
  }
  if (!sexValues.has(stored.sexChromosomes)) {
    problems.push({ code: 'invalidSexChromosomes' });
  }
  for (const list of ['unresolved', 'reconciliations', 'problems']) {
    if (!Array.isArray(stored[list])) {
      problems.push({ code: 'notAList', field: list });
    }
  }
  if (stored.status === 'quarantined' && stored.genome !== null) {
    problems.push({ code: 'quarantinedWithGenome' });
  }
  if (genomeStatuses.has(stored.status)) {
    const { valid, errors } = validateAppearanceGenome(stored.genome);
    if (!valid) {
      problems.push({ code: 'invalidGenome', errors });
    } else if (stored.genome.sexChromosomes !== stored.sexChromosomes) {
      problems.push({ code: 'sexChromosomesDisagree' });
    } else if (
      stored.status === 'genomeNative' &&
      !nativeProvenance.has(stored.genome.migrationProvenance)
    ) {
      problems.push({ code: 'notGenomeNative' });
    }
  }
  return problems;
}

/** Copies of brindle in a valid genome, on a known X chromosome or not. */
function brindleCopies(genome) {
  const { copies = [], unphasedCalls = [] } = genome.chromosomes.ECAX ?? {};
  const isBrindle = call => call.variantId === brindleVariantId;
  return (
    copies.flatMap(copy => copy.phasedVariants).filter(isBrindle).length +
    unphasedCalls.filter(isBrindle).reduce((sum, call) => sum + call.dosage, 0)
  );
}

/**
 * Whether a stored genome has the brindle copies its genotype gives. A genome
 * without brindle has no X block at all, so a block that was lost looks like a
 * healthy horse's; only this comparison tells them apart. Never throws.
 */
function brindleProblems(genome, colorGenotype, sexChromosomes) {
  try {
    const expected = fromLegacyColorGenotype(colorGenotype, { sexChromosomes }).genome;
    return brindleCopies(genome) === brindleCopies(expected) ? [] : [{ code: 'brindleDisagrees' }];
  } catch (error) {
    return [{ code: 'conversionFailed', message: String(error?.message ?? error) }];
  }
}

/**
 * Check a stored record against the horse it belongs to. Never throws.
 *
 * @param {unknown} stored - Horse.appearanceGenome
 * @param {{ colorGenotype: unknown, sex: unknown }} source - the horse's current values
 * @returns {{ state: 'missing'|'unreadable'|'stale'|'quarantined'|'current', record: object|null, problems: object[] }}
 */
export function readAppearanceGenomeRecord(stored, { colorGenotype, sex }) {
  if (stored === null || stored === undefined) {
    return { state: 'missing', record: null, problems: [] };
  }
  const problems = shapeProblems(stored);
  if (problems.length > 0) {
    return { state: 'unreadable', record: null, problems };
  }
  const sameSource =
    colorGenotype !== null &&
    colorGenotype !== undefined &&
    stored.sourceFingerprint === legacyGenotypeFingerprint(colorGenotype) &&
    stored.sexChromosomes === sexChromosomesFor(sex);
  if (!sameSource) {
    return { state: 'stale', record: stored, problems: [] };
  }
  if (!genomeStatuses.has(stored.status)) {
    return { state: 'quarantined', record: stored, problems: [] };
  }
  const disagreements = brindleProblems(stored.genome, colorGenotype, stored.sexChromosomes);
  return disagreements.length > 0
    ? { state: 'unreadable', record: null, problems: disagreements }
    : { state: 'current', record: stored, problems: [] };
}

/** Every call as chromosome:variant:dosage, order-free. */
function dosageSummary(genome) {
  const dosage = new Map();
  const add = (key, n) => dosage.set(key, (dosage.get(key) ?? 0) + n);
  for (const [chromosomeId, chromosome] of Object.entries(genome.chromosomes)) {
    chromosome.copies.forEach(copy =>
      copy.phasedVariants.forEach(c => add(`${chromosomeId}:${c.variantId}`, 1)),
    );
    chromosome.unphasedCalls.forEach(c => add(`${chromosomeId}:${c.variantId}`, c.dosage));
  }
  genome.unplacedCalls.forEach(c => add(`unplaced:${c.variantId}`, c.dosage));
  return orderFreeJson({
    calls: [...dosage].map(([key, n]) => `${key}:${n}`),
    observations: genome.legacyObservations,
    raw: genome.legacyRawValues,
  });
}

/** A copy of the genome without its genome-only calls; the input is never changed. */
function withoutGenomeOnlyCalls(genome) {
  const isColour = call => !genomeOnlyVariantIds.has(call.variantId);
  const chromosomes = {};
  for (const [chromosomeId, chromosome] of Object.entries(genome.chromosomes)) {
    const copies = chromosome.copies.map(copy => ({
      ...copy,
      phasedVariants: copy.phasedVariants.filter(isColour),
    }));
    const unphasedCalls = chromosome.unphasedCalls.filter(isColour);
    if (unphasedCalls.length > 0 || copies.some(copy => copy.phasedVariants.length > 0)) {
      chromosomes[chromosomeId] = { ...chromosome, copies, unphasedCalls };
    }
  }
  return { ...genome, chromosomes, unplacedCalls: genome.unplacedCalls.filter(isColour) };
}

/**
 * Cream and pearl on opposite copies, spelled as the live game does: `Cr/n` and
 * `prl/n`. The converter names the cream a second time in the pearl pair
 * (`cr/prl`) to keep the phase. The live game never writes that spelling, most
 * breed lists do not hold it, and reading it back adds a legacy observation the
 * genome never had. So the phase is dropped here, like every other phase; the
 * record keeps it. A genome converted from a stored `cr/prl` says so in its
 * observations and keeps that spelling.
 */
function withLivePearlSpelling(genotype, genome) {
  const storedThatWay = genome.legacyObservations.some(
    o => o.legacyLocus === 'Prl_Pearl' && o.token === 'cr',
  );
  return genotype.Prl_Pearl === 'cr/prl' && !storedThatWay
    ? { ...genotype, Prl_Pearl: 'prl/n' }
    : genotype;
}

/**
 * Every pair in the one order the live game writes (canonicalAllelePair): `W4/W20`,
 * never `W20/W4`, whichever parent gave which. A value that was stored unreadable is
 * handed back as it was.
 */
function withLivePairOrder(genotype, genome) {
  const raw = new Set(genome.legacyRawValues.map(value => value.legacyLocus));
  return Object.fromEntries(
    Object.entries(genotype).map(([locus, pair]) => [
      locus,
      raw.has(locus) ? pair : canonicalAllelePair(locus, pair),
    ]),
  );
}

/**
 * The legacy colorGenotype a genome projects to, and whether the projection
 * is verified: nothing but phase and the genome-only genes is lost, and
 * converting the projection forward again gives back the same colour calls,
 * dosages and legacy records.
 *
 * @param {object} genome - a valid appearance genome
 * @returns {{ colorGenotype: object, problems: object[] }}
 */
export function projectLegacyColorGenotype(genome) {
  const colourGenome = withoutGenomeOnlyCalls(genome);
  const { genotype: converted, loss } = toLegacyColorGenotype(colourGenome);
  const genotype = withLivePairOrder(withLivePearlSpelling(converted, colourGenome), colourGenome);
  const lost = loss.filter(l => l.code !== 'phaseDropped');
  if (lost.length > 0) {
    return { colorGenotype: genotype, problems: [{ code: 'projectionLoss', loss: lost }] };
  }
  const again = fromLegacyColorGenotype(genotype, { sexChromosomes: genome.sexChromosomes }).genome;
  return dosageSummary(again) === dosageSummary(colourGenome)
    ? { colorGenotype: genotype, problems: [] }
    : { colorGenotype: genotype, problems: [{ code: 'projectionMismatch' }] };
}

/**
 * A storable record for a genome that is its own source (a generated founder
 * or a bred foal), with the verified legacy projection to store beside it.
 * Never throws.
 *
 * @param {object} genome
 * @returns {{ status: 'built', record: object, colorGenotype: object }
 *   | { status: 'refused', problems: object[] }}
 */
export function buildGenomeNativeRecord(genome) {
  try {
    const { valid, errors } = validateAppearanceGenome(genome);
    if (!valid) {
      return { status: 'refused', problems: [{ code: 'invalidGenome', errors }] };
    }
    if (!nativeProvenance.has(genome.migrationProvenance)) {
      return { status: 'refused', problems: [{ code: 'notGenomeNative' }] };
    }
    const { colorGenotype, problems } = projectLegacyColorGenotype(genome);
    if (problems.length > 0) {
      return { status: 'refused', problems };
    }
    const record = {
      recordVersion: appearanceGenomeRecordVersion,
      sourceFingerprint: legacyGenotypeFingerprint(colorGenotype),
      sexChromosomes: genome.sexChromosomes,
      status: 'genomeNative',
      genome,
      unresolved: [],
      reconciliations: [],
      problems: [],
    };
    return { status: 'built', record, colorGenotype };
  } catch (error) {
    return {
      status: 'refused',
      problems: [{ code: 'projectionFailed', message: String(error?.message ?? error) }],
    };
  }
}
