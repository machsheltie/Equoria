/**
 * THROWAWAY, never to land (Equoria-dklvd.1, landings 3 and 4): `prisma migrate deploy` on a private lane database that stands
 * where the live version stands (every migration of the base commit, its breed rows, owned horses).
 */
import { it, expect, afterAll } from '@jest/globals';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  destroyLaneDatabase,
  laneName,
  laneUrlFor,
  newRunId,
  runSupervisedStep,
  withAdmin,
} from '../../../scripts/test-lane-db.mjs';
import { loadBreedSourceRows } from '../../../seed/syncBreedGeneticProfiles.mjs';

const added = '20261231180000_double_creams_part_three';
const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../../..');
const dbPackage = join(root, 'packages', 'database');
const schema = join(dbPackage, 'prisma');
const oldProfiles = JSON.parse(readFileSync(new URL('./throwawayOldProfiles.json', import.meta.url), 'utf8'));
const lane = laneName(newRunId(), 1);
const url = laneUrlFor(lane);
const holder = mkdtempSync(join(tmpdir(), 'dklvdL34-'));
const oldSchema = join(holder, 'prisma');
const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: url };
let client;

const deploy = from =>
  runSupervisedStep({
    args: [join(dbPackage, 'node_modules', 'prisma', 'build', 'index.js'), 'migrate', 'deploy', `--schema=${from}`],
    cwd: dbPackage,
    env,
    label: 'migrate deploy',
  });
const seed = script =>
  runSupervisedStep({ args: [join(root, 'backend', 'seed', script)], cwd: join(root, 'backend'), env, label: script });
const rowsOf = async sql => (await client.query(sql)).rows;
const breeds = () => rowsOf('SELECT to_jsonb(b) AS "row" FROM "breeds" b ORDER BY "id"');
const horses = () => rowsOf('SELECT to_jsonb(h) AS "row", h.xmin::text AS "version" FROM "horses" h ORDER BY "id"');
const migrations = () =>
  rowsOf(
    'SELECT "migration_name" AS "name", "finished_at" IS NOT NULL AS "done", "rolled_back_at" AS "undone" FROM "_prisma_migrations" ORDER BY 1',
  );

afterAll(async () => {
  await client?.end();
  await destroyLaneDatabase({ name: lane });
  rmSync(holder, { recursive: true, force: true });
}, 60000);

it('deploys on the current chain, turns every breed row into its breed file, and changes no owned horse', async () => {
  cpSync(schema, oldSchema, { recursive: true });
  rmSync(join(oldSchema, 'migrations', added), { recursive: true });
  await withAdmin(process.env, admin => admin.query(`CREATE DATABASE "${lane}"`));
  await deploy(oldSchema);
  await seed('seedDatabase.mjs');
  await seed('populateBreedsFromSql.mjs');
  client = new pg.Client({ connectionString: url });
  await client.connect();

  // The breed rows of the base commit.
  const changedNames = Object.keys(oldProfiles).sort();
  expect(changedNames).toHaveLength(38);
  for (const name of changedNames) {
    const done = await client.query('UPDATE "breeds" SET "breedGeneticProfile" = $2::jsonb WHERE "name" = $1', [
      name,
      JSON.stringify(oldProfiles[name]),
    ]);
    expect([name, done.rowCount]).toEqual([name, 1]);
  }
  // One owned horse of every breed.
  await client.query(`INSERT INTO "User" ("id", "username", "email", "password", "firstName", "lastName", "updatedAt")
    VALUES ('00000000-0000-4000-8000-000000000001', 'laneOwner', 'lane@example.invalid', 'none', 'Lane', 'Owner', now())`);
  await client.query(`INSERT INTO "horses" ("name", "sex", "dateOfBirth", "temperament", "gaitScores", "breedId", "userId",
      "colorGenotype", "phenotype")
    SELECT 'Lane ' || b."name", 'Mare', DATE '2026-01-01', 'Calm', '{}'::jsonb, b."id", '00000000-0000-4000-8000-000000000001',
      '{"E_Extension": "E/e", "Cr_Cream": "n/Cr"}'::jsonb, '{"colorName": "Classic Buckskin"}'::jsonb FROM "breeds" b`);

  const files = await loadBreedSourceRows();
  const unlikeFile = rows =>
    rows
      .filter(({ row }) => files.has(row.name))
      .filter(({ row }) => !isSame(row.breedGeneticProfile, files.get(row.name).profile))
      .map(({ row }) => row.name)
      .sort();
  const [breedsBefore, horsesBefore, chainBefore] = [await breeds(), await horses(), await migrations()];
  expect(unlikeFile(breedsBefore)).toEqual(changedNames);
  expect(chainBefore.map(({ name }) => name)).not.toContain(added);
  expect(horsesBefore).toHaveLength(breedsBefore.length);

  const said = await deploy(schema);
  expect(said).toContain(added);

  const chain = await migrations();
  const folders = readdirSync(join(schema, 'migrations'), { withFileTypes: true }).filter(entry => entry.isDirectory());
  expect(chain.map(({ name }) => name)).toEqual(folders.map(({ name }) => name).sort());
  expect(chain.filter(({ done, undone }) => !done || undone)).toEqual([]);
  expect(chain).toHaveLength(chainBefore.length + 1);

  const breedsAfter = await breeds();
  expect(unlikeFile(breedsAfter)).toEqual([]);
  expect(breedsAfter.filter(({ row }) => files.has(row.name))).toHaveLength(files.size);
  const moved = breedsAfter.filter(({ row }, i) => !isSame(row, breedsBefore[i].row)).map(({ row }) => row.name);
  expect(moved.sort()).toEqual(changedNames);
  for (const [i, { row }] of breedsAfter.entries()) {
    const { breedGeneticProfile: _new, ...rest } = row;
    const { breedGeneticProfile: _old, ...restBefore } = breedsBefore[i].row;
    expect(rest).toEqual(restBefore);
  }
  expect(await horses()).toEqual(horsesBefore);

  expect(await deploy(schema)).toContain('No pending migrations to apply');
  process.stdout.write(
    `LANE PROOF ${added}: chain ${chainBefore.length} to ${chain.length}; breed files ${files.size}, rows unlike their file ${changedNames.length} to 0; ${horsesBefore.length} owned horses unchanged\n`,
  );
}, 600000);

function isSame(a, b) {
  try {
    expect(a).toEqual(b);
    return true;
  } catch {
    return false;
  }
}
