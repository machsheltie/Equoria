/**
 * snapshot-horse-appearance.mjs
 *
 * Genetics Equoria-8xxnf.43: keeps every horse's coat as it was before the
 * genetics switch-over, shows what changed since, and puts the coat of named
 * horses back. The written steps are in docs/migration-deploy-checklist.md,
 * "Backup and restore of the live database". The bead that removes the
 * switch-over's one-time scripts deletes this one too.
 *
 *   --snapshot=<file>  Read only. Writes one line about the snapshot (database,
 *     time, horse count, checksum), then one line per horse. Refuses a file that
 *     exists, and any place inside a git checkout or this program's own folder,
 *     whether or not git would ignore it there. The file appears under its name
 *     only when it is complete. Reading it back refuses a file that was changed.
 *
 *   --compare=<file> [--allow-ids=1,2] [--hidden] [--rehearsal-copy]  Read only.
 *     Names every horse and field that differs, and every missing horse. Refuses
 *     a database with another name than the snapshot's, so a check meant for the
 *     live game cannot pass on the copy; `--rehearsal-copy` is for the copy and
 *     refuses the snapshot's own database. Not a failure: horses born since, and
 *     a starter horse whose new player chose its breed since. `--allow-ids`
 *     excuses only `phenotype` and `imageUrl`. The two hidden records are
 *     compared only with `--hidden`: the switch-over changes them on purpose.
 *
 *   --restore=<file> --ids=1,2 [--apply --confirm-database=<name>]  Dry run
 *     unless `--apply`. Puts back `phenotype`, `colorGenotype` and `imageUrl`
 *     of the named horses and touches nothing else, so a horse sold, renamed or
 *     bred since keeps that. There is no "all".
 *       - Stops before writing anything when one named horse is not in the
 *         snapshot or the database, has another breed, sex or parent now, or is
 *         a starter horse whose breed was chosen since: the old coat is not its.
 *         A filly that became a mare, or a colt a stallion, is the same horse.
 *       - Stops when the snapshot is of a database with another name.
 *       - Exits with 1 when every named horse already matches the snapshot:
 *         that is what naming the wrong snapshot looks like.
 *       - All writes are one transaction. Each is guarded by the values it
 *         read, so a horse changed during the run is skipped and listed.
 *       - The hidden records are not restored. The written steps say which
 *         scripts to run again, and which of them leave a finished record alone.
 *
 * DATABASE_URL picks the database; without it, backend/.env.
 *
 * Prints the database's host and name, counts, horse ids and field names: never a gene, a
 * value or a credential. Exits with 1 when something needs a look.
 */

import { createHash } from 'node:crypto';
import { existsSync, realpathSync } from 'node:fs';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import prisma from '../../packages/database/prismaClient.mjs';
import { horseSexFilterValues } from '../../packages/database/horseSexCanonical.mjs';
import { applyConfirmation, databaseTarget } from './backfill-appearance-pigment.mjs';

const snapshotKind = 'equoriaHorseAppearanceSnapshot';
const formatVersion = 1;
const programRoot = fileURLToPath(new URL('../../', import.meta.url));
const largestId = 2147483647;

/** The only fields a restore writes. */
const restoredFields = ['phenotype', 'colorGenotype', 'imageUrl'];
const parentFields = ['sireId', 'damId'];
const identityFields = ['breedId', 'sex', ...parentFields];
const comparedFields = [...restoredFields, ...identityFields];
const hiddenFields = ['appearanceGenome', 'appearanceTendencies'];
const allowedFields = new Set(['phenotype', 'imageUrl']);
const jsonFields = new Set(['phenotype', 'colorGenotype', ...hiddenFields]);

/** A refusal whose message is safe to print. */
export class SnapshotRefusal extends Error {
  name = 'SnapshotRefusal';
}

/** The game's own sex groups: a filly grows into a mare and a colt into a stallion. */
const sexGroups = [horseSexFilterValues('Mare'), horseSexFilterValues('Stallion')];

/** JSON columns are carried as their database text, which keeps SQL NULL apart from a JSON null. */
function sameValue(field, a, b) {
  if (a === b) {
    return true;
  }
  if (field === 'sex') {
    return sexGroups.some(group => group.includes(a) && group.includes(b));
  }
  return (
    jsonFields.has(field) &&
    a !== null &&
    b !== null &&
    isDeepStrictEqual(JSON.parse(a), JSON.parse(b))
  );
}

const differingFields = (fields, before, now) =>
  fields.filter(field => !sameValue(field, before[field], now[field]));

/** A new player's horse before its breed is chosen: that step replaces its coat, breed and sex. */
const starterChosenSince = (before, now) => before.starterPending && !now.starterPending;

async function databaseName(client) {
  const [{ name }] = await client.$queryRaw`SELECT current_database()::text AS name`;
  return name;
}

function readHorses(client, horseIds) {
  const everyHorse = !Array.isArray(horseIds);
  return client.$queryRaw`
    SELECT h.id, h.sex, h."breedId", h."sireId", h."damId", h."imageUrl",
           h.phenotype::text AS phenotype,
           h."colorGenotype"::text AS "colorGenotype",
           h."appearanceGenome"::text AS "appearanceGenome",
           h."appearanceTendencies"::text AS "appearanceTendencies",
           COALESCE(
             u.settings->>'completedOnboarding' = 'false'
               AND COALESCE(u.settings->>'onboardingStep', '0') = '0'
               AND NOT EXISTS (
                 SELECT 1 FROM horses older WHERE older."userId" = h."userId" AND older.id < h.id
               ),
             false
           ) AS "starterPending"
    FROM horses h LEFT JOIN "User" u ON u.id = h."userId"
    WHERE ${everyHorse}::boolean OR h.id = ANY(${everyHorse ? [] : horseIds}::int[])
    ORDER BY h.id
  `;
}

/** The real path of a new file, or a refusal when a commit or a deploy could pick it up there. */
export function safeSnapshotPath(file, root = programRoot) {
  const wanted = path.resolve(file);
  let folder;
  try {
    folder = realpathSync.native(path.dirname(wanted));
  } catch {
    throw new SnapshotRefusal('Refusing: the folder for the snapshot does not exist.');
  }
  const fromProgram = path.relative(realpathSync.native(root), folder);
  const inProgram =
    fromProgram !== '..' &&
    !fromProgram.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(fromProgram);
  let inCheckout = false;
  for (let at = folder; ; at = path.dirname(at)) {
    inCheckout ||= existsSync(path.join(at, '.git'));
    if (at === path.dirname(at)) {
      break;
    }
  }
  if (inProgram || inCheckout) {
    throw new SnapshotRefusal('Refusing: a snapshot must be written outside every repository.');
  }
  const target = path.join(folder, path.basename(wanted));
  if (existsSync(target)) {
    throw new SnapshotRefusal('Refusing: the snapshot file already exists.');
  }
  return target;
}

/** The file's text; the checksum covers everything else in it, the first line included. */
function snapshotText(header, horseLines) {
  const body = horseLines.map(line => `${line}\n`).join('');
  const checksum = createHash('sha256')
    .update(`${JSON.stringify(header)}\n${body}`)
    .digest('hex');
  return `${JSON.stringify({ ...header, checksum })}\n${body}`;
}

/** Reads a snapshot and refuses one that is cut off, changed or something else. */
export async function readSnapshotFile(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    throw new SnapshotRefusal('Refusing: the snapshot file cannot be read.');
  }
  const [firstLine, ...horseLines] = text.replace(/\n$/, '').split('\n');
  let header;
  let horses;
  try {
    header = JSON.parse(firstLine);
    horses = horseLines.map(line => JSON.parse(line));
  } catch {
    throw new SnapshotRefusal('Refusing: the snapshot file is damaged or incomplete.');
  }
  if (header?.kind !== snapshotKind || header.formatVersion !== formatVersion) {
    throw new SnapshotRefusal('Refusing: this is not a horse appearance snapshot.');
  }
  const { checksum: _checksum, ...sealed } = header;
  if (snapshotText(sealed, horseLines) !== text) {
    throw new SnapshotRefusal('Refusing: the snapshot file was changed after it was written.');
  }
  const byId = new Map(horses.map(horse => [horse?.id, horse]));
  const complete = horses.every(
    horse =>
      Number.isInteger(horse?.id) &&
      ['starterPending', ...comparedFields, ...hiddenFields].every(field => field in horse),
  );
  if (!complete || byId.size !== horses.length || horses.length !== header.horseCount) {
    throw new SnapshotRefusal('Refusing: the snapshot does not hold the horses it says it holds.');
  }
  return { header, horses: byId };
}

/**
 * @param {{ file: string, client?: object, horseIds?: number[]|null,
 *   log?: (msg: string) => void }} options - `horseIds` limits the run to those horses (tests)
 */
export async function snapshotHorseAppearance({
  file,
  client = prisma,
  horseIds = null,
  log = console.log,
}) {
  const target = safeSnapshotPath(file);
  const database = await databaseName(client);
  const horses = await readHorses(client, horseIds);
  const header = {
    kind: snapshotKind,
    formatVersion,
    database,
    takenAt: new Date().toISOString(),
    horseCount: horses.length,
  };
  const partial = `${target}.${process.pid}.partial`;
  try {
    const text = snapshotText(
      header,
      horses.map(horse => JSON.stringify(horse)),
    );
    await writeFile(partial, text, { flag: 'wx', mode: 0o600 });
    await readSnapshotFile(partial);
    if (existsSync(target)) {
      throw new SnapshotRefusal('Refusing: the snapshot file already exists.');
    }
    await rename(partial, target);
  } finally {
    await rm(partial, { force: true });
  }
  const summary = {
    mode: 'snapshot',
    database,
    snapshotFile: path.basename(target),
    snapshotTakenAt: header.takenAt,
    horses: horses.length,
  };
  log(JSON.stringify(summary, null, 2));
  return summary;
}

/** Which snapshot a run used, for its summary: the name and date tell two files apart. */
const snapshotUsed = (file, header) => ({
  snapshotFile: path.basename(file),
  snapshotDatabase: header.database,
  snapshotTakenAt: header.takenAt,
  snapshotHorses: header.horseCount,
});

function refuseAnotherDatabase(header, database, hint = '') {
  if (header.database !== database) {
    throw new SnapshotRefusal(
      `Refusing: the snapshot is of database "${header.database}", not of "${database}".${hint}`,
    );
  }
}

/**
 * @param {{ file: string, allowIds?: number[], compareHidden?: boolean, rehearsalCopy?: boolean,
 *   client?: object, horseIds?: number[]|null, log?: (msg: string) => void }} options
 */
export async function compareHorseAppearance({
  file,
  allowIds = [],
  compareHidden = false,
  rehearsalCopy = false,
  client = prisma,
  horseIds = null,
  log = console.log,
}) {
  const { header, horses: before } = await readSnapshotFile(file);
  const database = await databaseName(client);
  if (!rehearsalCopy) {
    refuseAnotherDatabase(header, database, ' Only for the copy, add --rehearsal-copy.');
  } else if (header.database === database) {
    throw new SnapshotRefusal(
      `Refusing: "${database}" is the snapshot's own database, not a copy. Leave --rehearsal-copy out.`,
    );
  }
  const rows = await readHorses(client, horseIds);
  const now = new Map(rows.map(row => [row.id, row]));
  const summary = {
    mode: 'compare',
    database,
    rehearsalCopy,
    ...snapshotUsed(file, header),
    horses: now.size,
    different: [],
    missingIds: [],
    allowed: [],
    starterChosenSinceIds: [],
    bornSinceIds: rows.map(row => row.id).filter(id => !before.has(id)),
  };
  const fields = compareHidden ? [...comparedFields, ...hiddenFields] : comparedFields;
  for (const [id, old] of before) {
    const row = now.get(id);
    if (!row) {
      summary.missingIds.push(id);
      continue;
    }
    let changed = differingFields(fields, old, row);
    if (changed.length > 0 && starterChosenSince(old, row)) {
      summary.starterChosenSinceIds.push(id);
      changed = changed.filter(field => parentFields.includes(field));
    }
    if (allowIds.includes(id)) {
      const excused = changed.filter(field => allowedFields.has(field));
      if (excused.length > 0) {
        summary.allowed.push({ id, fields: excused });
      }
      changed = changed.filter(field => !allowedFields.has(field));
    }
    if (changed.length > 0) {
      summary.different.push({ id, fields: changed });
    }
  }
  log(JSON.stringify(summary, null, 2));
  return summary;
}

/** Why this horse must not get its old coat back, or null. */
function restoreBlocker(old, row) {
  if (!old) {
    return { reason: 'notInSnapshot' };
  }
  if (!row) {
    return { reason: 'notInDatabase' };
  }
  if (starterChosenSince(old, row)) {
    return { reason: 'starterChosenSince' };
  }
  const fields = differingFields(identityFields, old, row);
  return fields.length > 0 ? { reason: 'notTheSameHorse', fields } : null;
}

function writeCoat(tx, old, row) {
  // jsonb is compared as its canonical text, so a coat changed since the read never matches.
  return tx.$executeRaw`
    UPDATE horses
    SET phenotype = ${old.phenotype}::jsonb,
        "colorGenotype" = ${old.colorGenotype}::jsonb,
        "imageUrl" = ${old.imageUrl}::text
    WHERE id = ${row.id}
      AND phenotype::text IS NOT DISTINCT FROM ${row.phenotype}::text
      AND "colorGenotype"::text IS NOT DISTINCT FROM ${row.colorGenotype}::text
      AND "imageUrl" IS NOT DISTINCT FROM ${row.imageUrl}::text
      AND sex = ${row.sex}
      AND "breedId" IS NOT DISTINCT FROM ${row.breedId}::int
      AND "sireId" IS NOT DISTINCT FROM ${row.sireId}::int
      AND "damId" IS NOT DISTINCT FROM ${row.damId}::int
  `;
}

/**
 * @param {{ file: string, ids: number[], apply?: boolean, client?: object,
 *   log?: (msg: string) => void }} options
 */
export async function restoreHorseAppearance({
  file,
  ids,
  apply = false,
  client = prisma,
  log = console.log,
}) {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new SnapshotRefusal('Refusing: name the horses to restore with --ids=1,2.');
  }
  const { header, horses: before } = await readSnapshotFile(file);
  const database = await databaseName(client);
  refuseAnotherDatabase(header, database);
  const wanted = [...new Set(ids)].sort((a, b) => a - b);
  const now = new Map((await readHorses(client, wanted)).map(row => [row.id, row]));
  const summary = {
    mode: apply ? 'apply' : 'dryRun',
    database,
    ...snapshotUsed(file, header),
    stoppedBeforeWriting: false,
    nothingToRestore: false,
    named: wanted.length,
    alreadyRestoredIds: [],
    toWrite: [],
    written: 0,
    changedDuringRunIds: [],
    genesRestoredIds: [],
    blocked: [],
    foalsBornSinceIds: [],
  };
  for (const id of wanted) {
    const blocker = restoreBlocker(before.get(id), now.get(id));
    if (blocker) {
      summary.blocked.push({ id, ...blocker });
      continue;
    }
    const fields = differingFields(restoredFields, before.get(id), now.get(id));
    if (fields.length === 0) {
      summary.alreadyRestoredIds.push(id);
    } else {
      summary.toWrite.push({ id, fields });
    }
  }
  summary.nothingToRestore = summary.alreadyRestoredIds.length === wanted.length;
  // They keep the coat they were born with; the operator only needs to know of them.
  const foals = await client.$queryRaw`
    SELECT id FROM horses
    WHERE "sireId" = ANY(${wanted}::int[]) OR "damId" = ANY(${wanted}::int[])
    ORDER BY id
  `;
  summary.foalsBornSinceIds = foals.map(foal => foal.id).filter(id => !before.has(id));

  if (summary.blocked.length > 0) {
    summary.stoppedBeforeWriting = true;
  } else if (apply && summary.toWrite.length > 0) {
    await client.$transaction(
      async tx => {
        for (const { id, fields } of summary.toWrite) {
          if ((await writeCoat(tx, before.get(id), now.get(id))) === 0) {
            summary.changedDuringRunIds.push(id);
            continue;
          }
          summary.written++;
          if (fields.includes('colorGenotype')) {
            summary.genesRestoredIds.push(id);
          }
        }
      },
      { maxWait: 10000, timeout: 120000 },
    );
  }
  log(JSON.stringify(summary, null, 2));
  return summary;
}

/** True when the command must exit with 1. */
export function needsAttention(summary) {
  return (
    summary.nothingToRestore === true ||
    ['different', 'missingIds', 'blocked', 'changedDuringRunIds'].some(
      list => (summary[list]?.length ?? 0) > 0,
    )
  );
}

function parseIds(name, text) {
  const ids = text.split(',').map(part => (/^[1-9]\d*$/.test(part) ? Number(part) : NaN));
  if (!ids.every(id => id <= largestId)) {
    throw new SnapshotRefusal(`Refusing: ${name} takes horse numbers, like ${name}=1,2.`);
  }
  return ids;
}

const modeOptions = {
  '--snapshot': [],
  '--compare': ['--allow-ids', '--hidden', '--rehearsal-copy'],
  '--restore': ['--ids', '--apply', '--confirm-database'],
};
const bareOptions = new Set(['--hidden', '--rehearsal-copy', '--apply']);

/** Reads the command line; anything unknown, repeated or out of place is refused, never ignored. */
export function parseCommand(argv) {
  const given = new Map();
  for (const arg of argv) {
    const [, name, value] = /^(--[a-z-]+)(?:=(.*))?$/s.exec(arg) ?? [];
    const bare = bareOptions.has(name);
    if (!name || given.has(name) || (bare ? value !== undefined : !value?.trim())) {
      throw new SnapshotRefusal('Refusing: an option is unknown, repeated or has no value.');
    }
    given.set(name, value ?? true);
  }
  const modes = Object.keys(modeOptions).filter(mode => given.has(mode));
  if (modes.length !== 1) {
    throw new SnapshotRefusal('Refusing: give one of --snapshot, --compare or --restore=<file>.');
  }
  const [mode] = modes;
  if ([...given.keys()].some(name => name !== mode && !modeOptions[mode].includes(name))) {
    throw new SnapshotRefusal(`Refusing: ${mode} does not take one of these options.`);
  }
  const ids = name => (given.has(name) ? parseIds(name, given.get(name)) : []);
  return {
    mode: mode.slice(2),
    file: given.get(mode),
    ids: ids('--ids'),
    allowIds: ids('--allow-ids'),
    compareHidden: given.has('--hidden'),
    rehearsalCopy: given.has('--rehearsal-copy'),
  };
}

async function main() {
  const argv = process.argv.slice(2);
  try {
    const { mode, file, ids, allowIds, compareHidden, rehearsalCopy } = parseCommand(argv);
    const target = databaseTarget(process.env.DATABASE_URL);
    if (target === null) {
      throw new SnapshotRefusal('Refusing: DATABASE_URL names no database.');
    }
    console.log(`Database "${target.database}" on host ${target.host}.`);
    let summary;
    if (mode === 'snapshot') {
      summary = await snapshotHorseAppearance({ file });
    } else if (mode === 'compare') {
      summary = await compareHorseAppearance({ file, allowIds, compareHidden, rehearsalCopy });
      if (rehearsalCopy) {
        console.log('This was the rehearsal copy. It says nothing about the live game.');
      }
    } else {
      const { apply, ok, message } = applyConfirmation({
        argv,
        databaseUrl: process.env.DATABASE_URL,
      });
      if (!ok) {
        throw new SnapshotRefusal(message);
      }
      console.log(message);
      summary = await restoreHorseAppearance({ file, ids, apply });
      if (summary.nothingToRestore) {
        console.log(
          'Nothing to put back: these horses already match this snapshot. Check that it is the right file.',
        );
      }
    }
    if (needsAttention(summary)) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    // Any other message could quote a value or a path, so only its kind is printed.
    console.error(
      error instanceof SnapshotRefusal
        ? error.message
        : `snapshot-horse-appearance failed: ${error.code ?? error.name}`,
    );
    process.exit(1);
  });
}
