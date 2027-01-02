/**
 * generate-appearance-tendency-means.mjs
 *
 * Genetics slice 4 (owner ruling q438): writes each breed's
 * `appearanceTendencyMeans` into its seed file (backend/data/breeds/*.txt) and
 * the matching data migration, ONCE, so the values are reviewed as a diff and
 * never recomputed at runtime. A file that already holds the key is reported,
 * never overwritten: an edit to a breed's Agouti weights or shading odds must
 * also set the means by hand (seed file and migration). The report lists the
 * breeds whose means are stale, and appearanceTendencyMeansMatchRule.test.mjs
 * fails on them (Equoria-r9xfn).
 *
 * Conversion rule (Codex, genetics-slice4-means):
 *   - Agouti: normalise the allele shares (A+, A, At, a) of the breed's
 *     A_Agouti genotype weights, then
 *       lowShare  = 1 - (1 - A+)^2
 *       midShare  = (1 - A+)^2 - (At + a)^2
 *       highShare = (At + a)^2 - a^2
 *       bayShare  = 1 - a^2
 *     bayBlackDistribution = round((200 low + 500 mid + 800 high) / bayShare),
 *     conditioned on bay-capable horses.
 *   - sooty, pangare, flaxen: the old presentation probability p of
 *     booleanModifiersPrevalence becomes round(500 + 100 x inverse-normal(p)),
 *     0 for p = 0 and 1000 for p = 1. Flaxen's p is already chestnut-conditional.
 *   - Per-breed overrides (Codex r2, owner q438) replace a derived value or mark
 *     it unknown. An unknown mean keeps a value: the median of that trait's
 *     rule-computed means over every breed whose value is not unknown (a
 *     neutral cross-breed prior), never the breed's own legacy percentage.
 *
 * Usage:
 *   node backend/scripts/generate-appearance-tendency-means.mjs           # report only
 *   node backend/scripts/generate-appearance-tendency-means.mjs --write   # seed files + migration
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  appearanceTendencyModelVersion,
  appearanceTendencyTraits,
  prevalenceToMean,
} from '../modules/horses/services/appearanceTendencyModel.mjs';

const scriptDir = dirname(fileURLToPath(import.meta.url));
export const breedsDir = resolve(scriptDir, '../data/breeds');
export const migrationPath = resolve(
  scriptDir,
  '../../packages/database/prisma/migrations/20261201130000_breeds_appearance_tendency_means/migration.sql',
);

/**
 * Sourced overrides (Codex r2 review, approved by the owner as q438). A number
 * replaces the derived mean; 'unknown' marks the trait unknown.
 *   Castillonnais bayBlackDistribution 692: IFCE programme counts (200 seal
 *     brown, 113 bay; black excluded).
 *   Bardigiano bayBlackDistribution 670: Emilia-Romagna breed standard shares.
 *   Exmoor pony bayBlackDistribution 650: part of the breed profile the owner
 *     approved (q443, 2026-12-03); it came in with the breed (75f7de35d).
 *   Fjord horse pangare 664: Norwegian Fjord Horse Registry, 95% expression.
 *   Castillonnais and Bardigiano sooty/pangare, Auvergne bayBlackDistribution/
 *   sooty/pangare: legacy values likely double-count the dark-bay appearance.
 *   Rocky Mountain flaxen: the breed's light mane is silver, not flaxen.
 *   Suffolk Punch flaxen: a transient foal appearance, not a lasting tendency.
 */
export const breedMeanOverrides = Object.freeze({
  Castillonnais: { bayBlackDistribution: 692, sooty: 'unknown', pangare: 'unknown' },
  Bardigiano: { bayBlackDistribution: 670, sooty: 'unknown', pangare: 'unknown' },
  Auvergne: { bayBlackDistribution: 'unknown', sooty: 'unknown', pangare: 'unknown' },
  'Exmoor pony': { bayBlackDistribution: 650 },
  'Fjord horse': { pangare: 664 },
  'Rocky Mountain': { flaxen: 'unknown' },
  'Suffolk Punch': { flaxen: 'unknown' },
});

/**
 * Breeds whose Agouti weights are all a/a, so no founder can be bay and the rule
 * gives no bayBlackDistribution. Their seeds hold the neutral midpoint, marked
 * 'derived'. A listed breed that gains a bay allele gets the rule value again.
 */
export const breedsWithoutBay = Object.freeze([
  'Arabo-Friesian',
  'Carrossier noir du Cotentin',
  'Esperia Pony',
  'Mallorquín horse',
  'Nivernais',
  'Trait du Maine',
]);
const withoutBayMean = 500;

const bayAnchors = { low: 200, mid: 500, high: 800 };

/** A seed file's breed name and profile. */
export function readSeedFile(path) {
  const body = readFileSync(path, 'utf8');
  const name = body.match(/^\('((?:[^']|'')+)', /m)[1].replace(/''/g, "'");
  const profile = JSON.parse(body.match(/\$json\$([\s\S]*)\$json\$/)[1]);
  return { name, body, profile };
}

/** Allele shares of A+, A, At and a from the breed's A_Agouti genotype weights, summing to 1. */
export function agoutiAlleleShares(profile) {
  const weights = profile?.alleleWeights?.A_Agouti ?? {};
  const shares = { 'A+': 0, A: 0, At: 0, a: 0 };
  let total = 0;
  for (const [pair, weight] of Object.entries(weights)) {
    for (const allele of pair.split('/')) {
      if (!Object.hasOwn(shares, allele) || !Number.isFinite(weight)) {
        throw new Error(`unreadable A_Agouti weight ${pair}`);
      }
      shares[allele] += weight / 2;
      total += weight / 2;
    }
  }
  if (!(total > 0)) {
    return null;
  }
  for (const allele of Object.keys(shares)) {
    shares[allele] /= total;
  }
  return shares;
}

/** bayBlackDistribution by the conversion rule, or null when no horse of the breed can be bay. */
export function bayBlackDistributionMean(shares) {
  if (shares === null) {
    return null;
  }
  const aPlus = shares['A+'];
  const recessive = shares.At + shares.a;
  const low = 1 - (1 - aPlus) ** 2;
  const mid = (1 - aPlus) ** 2 - recessive ** 2;
  const high = recessive ** 2 - shares.a ** 2;
  const bay = 1 - shares.a ** 2;
  if (!(bay > 0)) {
    return null;
  }
  const raw = (bayAnchors.low * low + bayAnchors.mid * mid + bayAnchors.high * high) / bay;
  return Math.round(Math.min(1000, Math.max(0, raw)));
}

/** The four rule-computed means of one profile (null where the rule gives none). */
export function ruleComputedMeans(profile) {
  const prevalence = profile?.booleanModifiersPrevalence ?? {};
  return {
    bayBlackDistribution: bayBlackDistributionMean(agoutiAlleleShares(profile)),
    sooty: prevalenceToMean(prevalence.sooty),
    pangare: prevalenceToMean(prevalence.pangare),
    flaxen: prevalenceToMean(prevalence.flaxen),
  };
}

/**
 * The mean one trait of a breed should hold: its override, the rule value, or the
 * no-bay midpoint. value is null when the mean is unknown.
 */
function expectedMean(name, trait, ruleValue) {
  const override = breedMeanOverrides[name]?.[trait];
  if (override === 'unknown') {
    return { value: null, status: 'unknown' };
  }
  if (override !== undefined) {
    return { value: override, status: 'override' };
  }
  if (ruleValue !== null) {
    return { value: ruleValue, status: 'derived' };
  }
  if (trait === 'bayBlackDistribution' && breedsWithoutBay.includes(name)) {
    return { value: withoutBayMean, status: 'derived' };
  }
  return { value: null, status: 'unknown' };
}

/**
 * The means of one seed profile that differ from the rule and the lists above, one
 * line each. An unknown mean is checked by status only: its value is a cross-breed
 * median frozen when it was written, and a fresh median drifts with every breed edit.
 */
export function staleAppearanceTendencyMeans(name, profile) {
  const rule = ruleComputedMeans(profile);
  const stale = [];
  for (const trait of appearanceTendencyTraits) {
    const expected = expectedMean(name, trait, rule[trait]);
    const actual = profile.appearanceTendencyMeans?.[trait];
    const sameValue = expected.value === null || actual?.value === expected.value;
    if (actual?.status !== expected.status || !sameValue) {
      stale.push(
        `${name} ${trait}: seed ${actual?.value} ${actual?.status}, rule ${expected.value ?? 'any value'} ${expected.status}`,
      );
    }
  }
  return stale;
}

function median(values) {
  const sorted = [...values].sort((x, y) => x - y);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/**
 * Every breed's appearanceTendencyMeans, plus the medians used for unknown means.
 *
 * @param {{ name: string, profile: object }[]} breeds
 */
export function computeAppearanceTendencyMeans(breeds) {
  const computed = breeds.map(({ name, profile }) => ({ name, rule: ruleComputedMeans(profile) }));
  const medians = {};
  for (const trait of appearanceTendencyTraits) {
    medians[trait] = median(
      computed
        .filter(({ name, rule }) => expectedMean(name, trait, rule[trait]).status !== 'unknown')
        .map(({ rule }) => rule[trait])
        .filter(value => value !== null),
    );
  }
  const means = {};
  for (const { name, rule } of computed) {
    const entry = { modelVersion: appearanceTendencyModelVersion };
    for (const trait of appearanceTendencyTraits) {
      const { value, status } = expectedMean(name, trait, rule[trait]);
      entry[trait] = { value: value ?? medians[trait], status };
    }
    means[name] = entry;
  }
  return { means, medians };
}

/** The seed-file text of one breed's means block, in the files' inline style. */
function meansBlock(entry) {
  const lines = appearanceTendencyTraits.map(
    trait => `    "${trait}": {"value": ${entry[trait].value}, "status": "${entry[trait].status}"}`,
  );
  return [
    '  "appearanceTendencyMeans": {',
    `    "modelVersion": ${entry.modelVersion},`,
    `${lines.join(',\n')}`,
    '  }',
  ].join('\n');
}

/**
 * The seed file with the means block inserted after booleanModifiersPrevalence.
 * Checked by parsing: the result must equal the old profile plus the new key.
 */
export function withMeansBlock(body, profile, entry) {
  const start = body.indexOf('"booleanModifiersPrevalence": {');
  const close = start < 0 ? -1 : body.indexOf('}', start);
  if (close < 0) {
    throw new Error('no booleanModifiersPrevalence block');
  }
  const hasComma = body[close + 1] === ',';
  const insertAt = hasComma ? close + 2 : close + 1;
  const insert = hasComma ? `\n${meansBlock(entry)},` : `,\n${meansBlock(entry)}`;
  const next = body.slice(0, insertAt) + insert + body.slice(insertAt);
  const parsed = JSON.parse(next.match(/\$json\$([\s\S]*)\$json\$/)[1]);
  const expected = { ...profile, appearanceTendencyMeans: entry };
  if (JSON.stringify(sortedKeys(parsed)) !== JSON.stringify(sortedKeys(expected))) {
    throw new Error('inserted block does not round-trip');
  }
  return next;
}

function sortedKeys(value) {
  if (Array.isArray(value)) {
    return value.map(sortedKeys);
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map(key => [key, sortedKeys(value[key])]),
    );
  }
  return value;
}

const sqlString = text => `'${text.replace(/'/g, "''")}'`;

/** The data migration: sets each breed's means on its DB profile unless it already has them. */
export function migrationSql(means) {
  const rows = Object.keys(means)
    .sort()
    .map(name => `  (${sqlString(name)}, ${sqlString(JSON.stringify(means[name]))}::jsonb)`);
  return `-- Genetics slice 4 (owner ruling q438, 2026-12-01): each breed's hidden
-- appearance-tendency means, the same JSON as "appearanceTendencyMeans" in
-- backend/data/breeds/*.txt (written by
-- backend/scripts/generate-appearance-tendency-means.mjs). Data only.
--
-- A row changes only when its profile has no "appearanceTendencyMeans" yet, so
-- running it again does nothing and a value edited since is left alone.

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(b."breedGeneticProfile", '{appearanceTendencyMeans}', v.means)
FROM (VALUES
${rows.join(',\n')}
) AS v(name, means)
WHERE b."name" = v.name
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND NOT (b."breedGeneticProfile" ? 'appearanceTendencyMeans');

COMMIT;
`;
}

function main() {
  const write = process.argv.includes('--write');
  const files = readdirSync(breedsDir)
    .filter(file => file.endsWith('.txt'))
    .sort();
  const breeds = files.map(file => ({ file, ...readSeedFile(join(breedsDir, file)) }));
  const { means, medians } = computeAppearanceTendencyMeans(breeds);

  const statusCounts = {};
  for (const entry of Object.values(means)) {
    for (const trait of appearanceTendencyTraits) {
      const key = `${trait}.${entry[trait].status}`;
      statusCounts[key] = (statusCounts[key] ?? 0) + 1;
    }
  }
  console.log(JSON.stringify({ breeds: breeds.length, medians, statusCounts }, null, 2));
  for (const name of Object.keys(breedMeanOverrides)) {
    console.log(`${name}: ${JSON.stringify(means[name])}`);
  }
  const stale = breeds
    .filter(({ profile }) => Object.hasOwn(profile, 'appearanceTendencyMeans'))
    .flatMap(({ name, profile }) => staleAppearanceTendencyMeans(name, profile));
  console.log(`Stale means: ${stale.length}`);
  stale.forEach(line => console.log(`  ${line}`));

  if (!write) {
    console.log('Report only. Pass --write to update the seed files and write the migration.');
    return;
  }
  let written = 0;
  const keptEdited = [];
  for (const { file, name, body, profile } of breeds) {
    if (Object.hasOwn(profile, 'appearanceTendencyMeans')) {
      if (JSON.stringify(profile.appearanceTendencyMeans) !== JSON.stringify(means[name])) {
        keptEdited.push(name);
      }
      continue;
    }
    writeFileSync(join(breedsDir, file), withMeansBlock(body, profile, means[name]));
    written++;
  }
  if (existsSync(migrationPath)) {
    console.log('Migration already exists; left unchanged.');
  } else {
    mkdirSync(dirname(migrationPath), { recursive: true });
    writeFileSync(migrationPath, migrationSql(means));
    console.log('Migration written.');
  }
  console.log(JSON.stringify({ seedFilesWritten: written, keptEdited }, null, 2));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main();
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}
