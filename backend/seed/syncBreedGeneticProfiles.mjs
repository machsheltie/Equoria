/**
 * syncBreedGeneticProfiles.mjs (Equoria-hxhqk)
 *
 * Copies each breed's genetic profile from the breed data files into
 * `breeds.breedGeneticProfile` for breeds that ALREADY EXIST in the target
 * database. By default it touches nothing else:
 *   - updates only the `breedGeneticProfile` column,
 *   - never inserts a breed, never deletes a breed,
 *   - never changes `name`, `description` or `defaultTrait`,
 *   - skips rows whose stored profile already equals the file profile
 *     (jsonb equality), so a second run changes 0 rows.
 *
 * --insert-missing (Equoria-rd1ed): production's breeds table was filled from
 * an older breed-name list, not from these files, so three file breeds never
 * got a row (Pony Of The Americas, Taishū horse — prod had the ASCII
 * 'Taishu horse' — and Tennessee Walking Horse), and this update-only sync
 * could not add them. With the flag, a file breed with no row is inserted with
 * the file's name, default_trait and profile (ON CONFLICT DO NOTHING, so a
 * second run inserts 0). A file breed whose name matches an existing row once
 * accents, case, spaces and invisible characters are folded is NOT inserted.
 *
 * With or without the flag, every row that is a file breed in another spelling is
 * reported as a near duplicate, also when the right name has a row too, together
 * with what a person must do about it. Its profile is not synced.
 *
 * --remove-retired (Equoria-rd1ed, owner ruling q337 2026-11-03: "keep
 * 'Tennessee Walking Horse' and remove the duplicate 'Tennessee Walking'"):
 * deletes the DB rows for the breed names in retiredBreedNames. A retired name
 * that still has a .txt file is refused (the files must go first), and a row
 * that any horse, breeder standing or Registry Championship still points at is
 * never deleted; it is reported instead (a standing is for good, Equoria-2xni0.4).
 * The delete is one guarded statement, so a second run deletes 0.
 *
 * Source of the profile: backend/data/breeds/*.txt — the files
 * populateBreedsFromSql.mjs loads into the DB locally. They carry the FULL
 * profile (color genetics + ratingProfiles + temperamentWeights). Owner ruling
 * 2026-10-22: one breed data set, the seed .txt files and the DB; there is no
 * parallel JSON copy (backend/data/breedProfiles.json was deleted, Equoria-fbnw8).
 *
 * The Pearl / Brindle allele-case normalization that populateBreedsFromSql
 * applies is reused (sanitizeSql), so the synced profile is byte-for-byte what
 * a local `npm run seed:breeds` stores.
 *
 * Usage (from the repository root; DATABASE_URL in the environment wins over
 * backend/.env):
 *   Dry run (default, writes nothing):
 *     node backend/seed/syncBreedGeneticProfiles.mjs
 *   Apply:
 *     node backend/seed/syncBreedGeneticProfiles.mjs --apply
 *   Also insert file breeds that have no DB row (dry run, then apply):
 *     node backend/seed/syncBreedGeneticProfiles.mjs --insert-missing --dry-run
 *     node backend/seed/syncBreedGeneticProfiles.mjs --insert-missing --apply
 *   Remove the retired duplicate breed rows (dry run, then apply):
 *     node backend/seed/syncBreedGeneticProfiles.mjs --remove-retired --dry-run
 *     node backend/seed/syncBreedGeneticProfiles.mjs --remove-retired --apply
 *   (--dry-run is the default and is accepted to make the intent explicit;
 *   it wins if both --dry-run and --apply are given.)
 *
 * Output: counts of breeds that would update / updated, already in sync,
 * file breeds with no DB row (never inserted), and DB breeds with no file.
 */

import { readdir, readFile } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { sanitizeSql } from './populateBreedsFromSql.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

export const defaultBreedDataDir = join(__dirname, '..', 'data', 'breeds');

// Same meta/template exclusions as the populateBreedsFromSql.mjs skip list.
const skipFiles = new Set(['generichorse.txt', '_breed-list.txt', '_gait-registry.txt']);

/**
 * Parse one breed .txt file into { name, profile }.
 * Throws on any file that is not a single-breed INSERT with a $json$ profile.
 *
 * @param {string} rawSql
 * @param {string} fileLabel - used in error messages
 * @returns {{ name: string, defaultTrait: string, profile: object }}
 */
export function parseBreedSourceFile(rawSql, fileLabel) {
  const sql = sanitizeSql(rawSql);
  const nameMatch = sql.match(/VALUES\s*\(\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'/);
  if (!nameMatch) {
    throw new Error(
      `${fileLabel}: no INSERT ... VALUES ('<name>', '<default_trait>', ...) row found`,
    );
  }
  const name = nameMatch[1].replace(/''/g, "'");
  const defaultTrait = nameMatch[2].replace(/''/g, "'");
  const start = sql.indexOf('$json$');
  const end = start === -1 ? -1 : sql.indexOf('$json$', start + '$json$'.length);
  if (start === -1 || end === -1) {
    throw new Error(`${fileLabel}: no $json$ ... $json$ profile found`);
  }
  let profile;
  try {
    profile = JSON.parse(sql.slice(start + '$json$'.length, end));
  } catch (err) {
    throw new Error(`${fileLabel}: profile JSON does not parse: ${err.message}`, { cause: err });
  }
  if (profile === null || typeof profile !== 'object' || Array.isArray(profile)) {
    throw new Error(`${fileLabel}: profile is not a JSON object`);
  }
  if (!profile.ratingProfiles || !profile.temperamentWeights) {
    throw new Error(`${fileLabel}: profile lacks ratingProfiles or temperamentWeights`);
  }
  return { name, defaultTrait, profile };
}

/**
 * Read every breed .txt file in a directory.
 *
 * @param {string} [dataDir]
 * @returns {Promise<Map<string, object>>} breed name -> full profile
 */
export async function loadBreedSourceProfiles(dataDir = defaultBreedDataDir) {
  const rows = await loadBreedSourceRows(dataDir);
  return new Map([...rows].map(([name, row]) => [name, row.profile]));
}

/**
 * Read every breed .txt file in a directory, keeping its default_trait.
 *
 * @param {string} [dataDir]
 * @returns {Promise<Map<string, { defaultTrait: string, profile: object }>>}
 */
export async function loadBreedSourceRows(dataDir = defaultBreedDataDir) {
  const files = (await readdir(dataDir))
    .filter(f => f.endsWith('.txt') && !skipFiles.has(f))
    .sort();
  const rows = new Map();
  for (const file of files) {
    const { name, defaultTrait, profile } = parseBreedSourceFile(
      await readFile(join(dataDir, file), 'utf8'),
      file,
    );
    if (rows.has(name)) {
      throw new Error(`${file}: breed "${name}" is defined by more than one file`);
    }
    rows.set(name, { defaultTrait, profile });
  }
  return rows;
}

// What a breed name may differ in and still be the same breed, besides capitals: accents (the four
// blocks of combining marks), and everything with nothing to see: Unicode's spaces, control, format
// and default-ignorable characters, and the empty Braille cell. A list and not the Unicode classes,
// because Postgres does not know them; the suite named below holds the list against the classes.
const spellingNoise = [
  [0x1, 0x20],
  [0x7f, 0xa0],
  [0xad],
  [0x300, 0x36f],
  [0x600, 0x605],
  [0x61c],
  [0x6dd],
  [0x70f],
  [0x890, 0x891],
  [0x8e2],
  [0x115f, 0x1160],
  [0x1680],
  [0x17b4, 0x17b5],
  [0x180b, 0x180f],
  [0x1ab0, 0x1aff],
  [0x1dc0, 0x1dff],
  [0x2000, 0x200f],
  [0x2028, 0x202f],
  [0x205f, 0x206f],
  [0x20d0, 0x20ff],
  [0x2800],
  [0x3000],
  [0x3164],
  [0xfe00, 0xfe0f],
  [0xfe20, 0xfe2f],
  [0xfeff],
  [0xffa0],
  [0xfff0, 0xfffb],
  [0x110bd],
  [0x110cd],
  [0x13430, 0x1343f],
  [0x1bca0, 0x1bca3],
  [0x1d173, 0x1d17a],
  [0xe0000, 0xe0fff],
];
const hex = (code, width) => code.toString(16).padStart(width, '0');
const noiseSet = write => `[${spellingNoise.map(range => range.map(write).join('-')).join('')}]`;
const spellingNoisePattern = new RegExp(
  noiseSet(code => `\\u{${hex(code, 4)}}`),
  'gu',
);
const spellingNoiseSql = noiseSet(code =>
  code > 0xffff ? `\\U${hex(code, 8)}` : `\\u${hex(code, 4)}`,
);

/** Fold a breed name for near-duplicate detection: accents, case, spaces and invisible characters removed. */
export function foldBreedName(name) {
  return name.normalize('NFD').replace(spellingNoisePattern, '').toLowerCase();
}

/**
 * The same rule as a Postgres expression. A migration that compares breed names carries this text
 * (breedNameSpelling.integration.test.mjs): where the two differ, its printed repair cannot work.
 *
 * @param {string} expression - SQL for the name
 */
export function foldBreedNameSql(expression) {
  return `lower(regexp_replace(normalize(${expression}, NFD), '${spellingNoiseSql}', '', 'g'))`;
}

/**
 * What a person must run when a breed has a second row: one transaction, as a format() template
 * where %1$s is the row to keep and %2$s the extra one, with an UPDATE for every table that points
 * at a breed. The lock comes first: a horse needs a lock on its breed's row to be stored, so from
 * there on none can be added to the extra row, and one being added is waited for and moved. Without
 * it, deleting the row would leave such a horse without a breed (ON DELETE SET NULL).
 * A migration that prints these steps carries this text (breedNameSpelling.integration.test.mjs).
 */
export const breedMergeSql = `"moves" AS (
    SELECT 'BEGIN; SELECT "id" FROM "breeds" WHERE "id" = %2$s FOR UPDATE; ' || coalesce(string_agg(
      format('UPDATE %s SET %I = %%1$s WHERE %I = %%2$s; ', "key"."conrelid"::regclass, "column"."attname", "column"."attname"),
      '' ORDER BY "key"."conrelid"::regclass::text, "column"."attname"
    ), '') || 'DELETE FROM "breeds" WHERE "id" = %2$s; COMMIT;' AS "template"
    FROM "pg_constraint" AS "key"
    JOIN "pg_attribute" AS "column" ON "column"."attrelid" = "key"."conrelid" AND "column"."attnum" = "key"."conkey"[1]
    WHERE "key"."contype" = 'f' AND "key"."confrelid" = '"breeds"'::regclass
  )`;

/** The steps of breedMergeSql for these pairs of rows, in the same order. */
async function printedMerges(db, pairs) {
  if (pairs.length === 0) {
    return [];
  }
  const rows = await db.$queryRawUnsafe(
    `WITH ${breedMergeSql}
     SELECT format("moves"."template", "pair"."row" ->> 'kept', "pair"."row" ->> 'extra') AS "steps"
       FROM "moves" CROSS JOIN jsonb_array_elements($1::jsonb) WITH ORDINALITY AS "pair" ("row", "at")
      ORDER BY "pair"."at"`,
    JSON.stringify(pairs),
  );
  return rows.map(row => row.steps);
}

/**
 * Sync `breeds.breedGeneticProfile` from the given profiles. Only rows whose
 * name matches a profile AND whose stored profile differs are touched; the
 * update is one statement, so it applies to all of them or none.
 *
 * @param {object} db - a Prisma client (or interactive transaction client)
 * @param {object} opts
 * @param {Map<string, object>} opts.profiles - breed name -> full profile
 * @param {boolean} [opts.apply=false] - false = report only, write nothing
 * @param {boolean} [opts.insertMissing=false] - also insert file breeds with no row
 * @param {Map<string, string>} [opts.defaultTraits] - breed name -> default_trait,
 *   required for every breed insertMissing would insert
 * @returns {Promise<{
 *   apply: boolean,
 *   sourceCount: number,
 *   changed: string[],        // updated (apply) or would update (dry run)
 *   alreadyInSync: number,
 *   missingInDb: string[],    // file breeds with no DB row after this run
 *   inserted: string[],       // inserted (apply) or would insert (dry run)
 *   nearDuplicates: Array<{ file: string, db: string }>, // DB rows that spell a file breed differently
 *   nearDuplicateRepairs: string[], // what a person must do about each of them, in the same order
 *   dbWithoutSource: string[] // DB breeds with no file (left untouched)
 * }>}
 */
export async function syncBreedGeneticProfiles(
  db,
  { profiles, apply = false, insertMissing = false, defaultTraits = new Map() },
) {
  if (!(profiles instanceof Map) || profiles.size === 0) {
    throw new Error('syncBreedGeneticProfiles requires a non-empty Map of breed profiles');
  }
  const payload = JSON.stringify(Object.fromEntries(profiles));
  const names = [...profiles.keys()];

  const dbRows = await db.$queryRawUnsafe('SELECT id, name FROM breeds ORDER BY id');
  const existingIds = new Map(dbRows.filter(r => profiles.has(r.name)).map(r => [r.name, r.id]));
  let missingInDb = names.filter(n => !existingIds.has(n)).sort();

  const inserted = [];
  const fileByFold = new Map(names.map(n => [foldBreedName(n), n]));
  const respelled = dbRows
    .filter(r => !profiles.has(r.name) && fileByFold.has(foldBreedName(r.name)))
    .map(r => ({ id: r.id, db: r.name, file: fileByFold.get(foldBreedName(r.name)) }));
  const nearDuplicates = respelled.map(({ file, db: stored }) => ({ file, db: stored }));
  const merges = await printedMerges(
    db,
    respelled
      .filter(({ file }) => existingIds.has(file))
      .map(({ id, file }) => ({ kept: existingIds.get(file), extra: id })),
  );
  const nearDuplicateRepairs = respelled.map(({ id, file }) =>
    existingIds.has(file)
      ? `both rows exist: move everything of row ${id} to row ${existingIds.get(file)} and delete row ${id} (if a line is refused, the whole step is undone: ask before going on): ${merges.shift()}`
      : `UPDATE "breeds" SET "name" = '${file.replace(/'/g, "''")}' WHERE "id" = ${id};`,
  );
  if (insertMissing && missingInDb.length > 0) {
    const respelledFiles = new Set(respelled.map(r => r.file));
    const toInsert = [];
    for (const name of missingInDb) {
      if (respelledFiles.has(name)) {
        continue;
      }
      const defaultTrait = defaultTraits.get(name);
      if (typeof defaultTrait !== 'string' || defaultTrait.length === 0) {
        throw new Error(`insertMissing: no defaultTrait for "${name}"`);
      }
      toInsert.push({ name, defaultTrait, profile: profiles.get(name) });
    }
    if (apply && toInsert.length > 0) {
      const rows = await db.$queryRawUnsafe(
        `INSERT INTO breeds (name, "defaultTrait", "breedGeneticProfile")
         SELECT r->>'name', r->>'defaultTrait', r->'profile'
           FROM jsonb_array_elements($1::jsonb) AS r
         ON CONFLICT (name) DO NOTHING
         RETURNING name`,
        JSON.stringify(toInsert),
      );
      inserted.push(...rows.map(r => r.name));
      const insertedNames = new Set(inserted);
      missingInDb = missingInDb.filter(n => !insertedNames.has(n));
    } else {
      inserted.push(...toInsert.map(r => r.name));
    }
    inserted.sort();
  }

  const changedRows = apply
    ? await db.$queryRawUnsafe(
        `WITH src AS (SELECT key AS name, value AS profile FROM jsonb_each($1::jsonb))
         UPDATE breeds b SET "breedGeneticProfile" = src.profile
           FROM src
          WHERE b.name = src.name
            AND b."breedGeneticProfile" IS DISTINCT FROM src.profile
         RETURNING b.name`,
        payload,
      )
    : await db.$queryRawUnsafe(
        `WITH src AS (SELECT key AS name, value AS profile FROM jsonb_each($1::jsonb))
         SELECT b.name FROM breeds b JOIN src ON b.name = src.name
          WHERE b."breedGeneticProfile" IS DISTINCT FROM src.profile`,
        payload,
      );
  const changed = changedRows.map(r => r.name).sort();

  const others = await db.$queryRawUnsafe(
    'SELECT name FROM breeds WHERE NOT (name = ANY($1::text[])) ORDER BY name',
    names,
  );

  return {
    apply,
    sourceCount: profiles.size,
    changed,
    alreadyInSync: existingIds.size - changed.length,
    missingInDb,
    inserted,
    nearDuplicates,
    nearDuplicateRepairs,
    dbWithoutSource: others.map(r => r.name),
  };
}

/**
 * Breed names the owner has retired. Their seed files and JSON entries are
 * already gone; --remove-retired deletes any DB row still carrying the name.
 * q337 (2026-11-03): 'Tennessee Walking' duplicated 'Tennessee Walking Horse'.
 */
export const retiredBreedNames = Object.freeze(['Tennessee Walking']);

/**
 * Delete the DB rows of retired breed names that no horse, breeder standing or
 * Registry Championship references.
 *
 * @param {object} db - a Prisma client (or interactive transaction client)
 * @param {object} opts
 * @param {Map<string, object>} opts.profiles - the current source breeds; a
 *   retired name still among them is refused
 * @param {boolean} [opts.apply=false] - false = report only, delete nothing
 * @param {readonly string[]} [opts.retiredNames=retiredBreedNames]
 * @returns {Promise<{
 *   apply: boolean,
 *   removed: string[],                              // deleted (apply) or would delete (dry run)
 *   inUse: Array<{ name: string, horses: number }>, // kept: horses still point at it
 *   // kept: its registry holds breeder standings or Registry Championships
 *   inRegistry: Array<{ name: string, breederStandings: number, registryShows: number }>,
 * }>}
 */
export async function removeRetiredBreeds(
  db,
  { profiles, apply = false, retiredNames = retiredBreedNames },
) {
  if (!(profiles instanceof Map) || profiles.size === 0) {
    throw new Error('removeRetiredBreeds requires a non-empty Map of breed profiles');
  }
  const stillInFiles = retiredNames.filter(n => profiles.has(n));
  if (stillInFiles.length > 0) {
    throw new Error(
      `removeRetiredBreeds: retired breed(s) still have a .txt file: ${stillInFiles.join(', ')}`,
    );
  }
  const names = [...retiredNames];
  const rows = await db.$queryRawUnsafe(
    `SELECT b.name,
            (SELECT count(*)::int FROM horses h WHERE h."breedId" = b.id) AS horses,
            (SELECT count(*)::int FROM breeder_standings t WHERE t."breedId" = b.id) AS "breederStandings",
            (SELECT count(*)::int FROM shows s WHERE s."registryBreedId" = b.id) AS "registryShows"
       FROM breeds b WHERE b.name = ANY($1::text[]) ORDER BY b.name`,
    names,
  );
  const inUse = rows.filter(r => r.horses > 0).map(r => ({ name: r.name, horses: r.horses }));
  const inRegistry = rows
    .filter(r => r.breederStandings > 0 || r.registryShows > 0)
    .map(({ name, breederStandings, registryShows }) => ({
      name,
      breederStandings,
      registryShows,
    }));
  let removed;
  if (apply) {
    const deleted = await db.$queryRawUnsafe(
      `DELETE FROM breeds b
        WHERE b.name = ANY($1::text[])
          AND NOT EXISTS (SELECT 1 FROM horses h WHERE h."breedId" = b.id)
          AND NOT EXISTS (SELECT 1 FROM breeder_standings t WHERE t."breedId" = b.id)
          AND NOT EXISTS (SELECT 1 FROM shows s WHERE s."registryBreedId" = b.id)
        RETURNING b.name`,
      names,
    );
    removed = deleted.map(r => r.name);
  } else {
    const kept = new Set([...inUse, ...inRegistry].map(r => r.name));
    removed = rows.map(r => r.name).filter(name => !kept.has(name));
  }
  return { apply, removed: removed.sort(), inUse, inRegistry };
}

function describeTarget() {
  const url = process.env.DATABASE_URL ?? '';
  const match = url.match(/@([^/?]+)\/([^?]*)/);
  return match ? `${match[1]}/${match[2]}` : '(DATABASE_URL not parsed)';
}

async function main() {
  const apply = process.argv.includes('--apply') && !process.argv.includes('--dry-run');
  const insertMissing = process.argv.includes('--insert-missing');
  const removeRetired = process.argv.includes('--remove-retired');
  const rows = await loadBreedSourceRows();
  const profiles = new Map([...rows].map(([name, row]) => [name, row.profile]));
  const defaultTraits = new Map([...rows].map(([name, row]) => [name, row.defaultTrait]));
  const { default: prisma } = await import('../../packages/database/prismaClient.mjs');
  try {
    console.log(
      `breedGeneticProfile sync — target ${describeTarget()} — ${apply ? 'APPLY' : 'DRY RUN (no writes)'}`,
    );
    console.log(`  source breeds (.txt): ${profiles.size}`);
    if (removeRetired) {
      const gone = await removeRetiredBreeds(prisma, { profiles, apply });
      console.log(
        `  retired breed rows ${apply ? 'deleted' : 'would delete'}: ${gone.removed.length}`,
      );
      gone.removed.forEach(n => console.log(`    x ${n}`));
      console.log(`  retired breed rows kept, horses still use them: ${gone.inUse.length}`);
      gone.inUse.forEach(u => console.log(`    ! ${u.name} (${u.horses} horses)`));
      console.log(
        `  retired breed rows kept, their registry names them: ${gone.inRegistry.length}`,
      );
      gone.inRegistry.forEach(r =>
        console.log(
          `    ! ${r.name} (${r.breederStandings} breeder standings, ${r.registryShows} Registry Championships)`,
        ),
      );
    }
    const r = await syncBreedGeneticProfiles(prisma, {
      profiles,
      apply,
      insertMissing,
      defaultTraits,
    });
    console.log(`  ${apply ? 'updated' : 'would update'}: ${r.changed.length}`);
    console.log(`  already in sync: ${r.alreadyInSync}`);
    if (insertMissing) {
      console.log(`  ${apply ? 'inserted' : 'would insert'}: ${r.inserted.length}`);
      r.inserted.forEach(n => console.log(`    + ${n}`));
    }
    console.log(
      `  DB rows that spell a file breed differently (not synced, no second row inserted): ${r.nearDuplicates.length}`,
    );
    r.nearDuplicates.forEach((d, at) =>
      console.log(`    ! file "${d.file}" vs DB "${d.db}": ${r.nearDuplicateRepairs[at]}`),
    );
    console.log(
      `  file breeds with no DB row${insertMissing ? '' : ' (not inserted; see --insert-missing)'}: ${r.missingInDb.length}`,
    );
    r.missingInDb.forEach(n => console.log(`    - ${n}`));
    console.log(`  DB breeds with no file (left untouched): ${r.dbWithoutSource.length}`);
    r.dbWithoutSource.forEach(n => console.log(`    - ${n}`));
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(err => {
    console.error('syncBreedGeneticProfiles failed:', err);
    process.exitCode = 1;
  });
}
