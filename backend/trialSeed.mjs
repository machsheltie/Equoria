// THROWAWAY (Equoria-yaagy.7): fills a disposable database for the career totals trial. Taken from
// measureSeed.mjs of Equoria-yaagy.6; here result ids rise with the show, as the game writes them,
// and some results are older than the day prizes began to be added to a horse. Never lands.
if (process.env.GITHUB_ACTIONS !== 'true') {
  throw new Error('refusing: runs only on a throwaway database on GitHub');
}

const { default: prisma } = await import('../packages/database/prismaClient.mjs');
const { testHorseData } = await import('./__tests__/helpers/createTestHorse.mjs');
const { competitionDisciplines } = await import('./modules/competition/rules/disciplineRules.mjs');
const { preloadBreedProfiles } = await import('./modules/horses/data/breedProfileLoader.mjs');
const { gameMonthKey } = await import('./utils/gameTime.mjs');

export const scale = Number(process.env.MEASURE_SCALE ?? 1);
export const horsesMade = Math.round(300_000 * scale);
export const playersMade = Math.max(110, Math.round(3_000 * scale));
export const showsMade = Math.max(2_000, Math.round(100_000 * scale));
export const say = line => process.stdout.write(`TRIAL ${line}\n`);
export const run = sql => prisma.$executeRawUnsafe(sql);
export { prisma };
export const month = gameMonthKey();

// A bulk write: no foreign key checks (the rows are made to fit), one transaction.
export const bulk = sql =>
  prisma.$transaction(
    async tx => {
      await tx.$executeRawUnsafe("SET LOCAL session_replication_role = 'replica'");
      await tx.$executeRawUnsafe('SET LOCAL synchronous_commit = off');
      await tx.$executeRawUnsafe("SET LOCAL work_mem = '256MB'");
      await tx.$executeRawUnsafe("SET LOCAL maintenance_work_mem = '512MB'");
      await tx.$executeRawUnsafe('SET LOCAL max_parallel_maintenance_workers = 0');
      await tx.$executeRawUnsafe(sql);
    },
    { timeout: 900_000, maxWait: 900_000 },
  );

const step = async (label, sql) => {
  const start = performance.now();
  await bulk(sql);
  say(`seeded ${label} in ${((performance.now() - start) / 1000).toFixed(1)} s`);
};

export async function seed() {
  const disciplines = [...competitionDisciplines];
  await preloadBreedProfiles(prisma);
  const template = await prisma.user.create({
    data: {
      username: 'measureTemplate',
      email: 'measureTemplate@example.invalid',
      password: 'x',
      firstName: 'M',
      lastName: 'T',
    },
  });
  await step(
    'players',
    `WITH made AS MATERIALIZED (SELECT jsonb_populate_record(NULL::"User", to_jsonb(u) || jsonb_build_object(
      'id', 'm' || g, 'username', 'measure' || g, 'email', 'm' || g || '@example.invalid', 'xp', (g * 37) % 900,
      'money', 1000000)) x
      FROM "User" u, generate_series(1, ${playersMade}) g WHERE u.id = '${template.id}')
     INSERT INTO "User" SELECT (x).* FROM made`,
  );

  // Complete horses, as the fixtures make them, copied with their own figures. A sixth has never
  // earned anything; the rest have many equal figures.
  const templates = [];
  for (let i = 0; i < 20; i++) {
    const made = await prisma.horse.create({
      data: await testHorseData(prisma, {
        name: `measure-template-${i}`,
        sex: 'Mare',
        userId: template.id,
      }),
    });
    templates.push(made.id);
  }
  await step(
    'horses',
    `WITH t AS MATERIALIZED (
       SELECT to_jsonb(x) j, row_number() OVER (ORDER BY id) - 1 n FROM "horses" x WHERE id IN (${templates.join(',')})
     ), made AS MATERIALIZED (SELECT jsonb_populate_record(NULL::"horses", t.j || jsonb_build_object(
       'id', 1000000 + g, 'name', 'Measure ' || g, 'userId', 'm' || (1 + (g - 1) % ${playersMade}),
       'totalEarnings', CASE WHEN g % 6 = 0 THEN 0 ELSE ((g::bigint * 7919) % 2000) * 50 END,
       'horseXp', CASE WHEN g % 6 = 0 THEN 0 ELSE ((g::bigint * 104729) % 9000) * 5 END)) x
     FROM generate_series(1, ${horsesMade}) g JOIN t ON t.n = g % 20)
     INSERT INTO "horses" SELECT (x).* FROM made`,
  );
  // The viewer m1 has 500 horses.
  await run(`UPDATE "horses" SET "userId" = 'm1' WHERE id IN (
    SELECT id FROM "horses" WHERE id > 1000000 AND "userId" <> 'm1' ORDER BY md5(id::text) LIMIT 400)`);

  await run(
    `CREATE TABLE "measureDisciplines" AS SELECT * FROM unnest(ARRAY[${disciplines
      .map(name => `'${name.replaceAll("'", "''")}'`)
      .join(',')}]) WITH ORDINALITY AS d(name, n)`,
  );
  const show = await prisma.show.create({
    data: {
      name: 'Measure show template',
      discipline: disciplines[0],
      levelMin: 1,
      levelMax: 10,
      entryFee: 0,
      prize: 0,
      runDate: new Date(),
      status: 'completed',
    },
  });
  await step(
    'shows',
    `WITH made AS MATERIALIZED (SELECT jsonb_populate_record(NULL::"shows", to_jsonb(s) || jsonb_build_object(
      'id', 1000000 + g, 'name', 'Measure show ' || g, 'discipline', d.name,
      'runDate', now() - g * interval '1 minute')) x
      FROM "shows" s, generate_series(0, ${showsMade - 1}) g
      JOIN "measureDisciplines" d ON d.n = 1 + g % ${disciplines.length}
      WHERE s.id = ${show.id})
     INSERT INTO "shows" SELECT (x).* FROM made`,
  );

  // One horse in 50 has 138 results, one in 5 has 14, the others 2 to 4: about 2.3 million, ids
  // rising with the show (s is how long ago it ran, so the highest s comes first). One horse in
  // ten was sold after its first half; one result in 200 names no entrant, one in 300 has no
  // placement yet; one prize in 97 has cents. The shows reach back past 2026-10-23.
  const inputs = JSON.stringify({
    version: 3,
    ability: 61.25,
    temperament: 1.5,
    training: 12,
    tack: { saddle: 5, bridle: 5 },
    luck: { roll: 0.4137, spread: 9 },
    rider: { skill: 4, bonus: 2.5 },
    traits: [{ key: 'steady', amount: 1.25 }],
    tieRolls: [],
  });
  const indexes = await prisma.$queryRawUnsafe(`SELECT indexname, indexdef FROM pg_indexes
    WHERE tablename = 'competition_results' AND indexname NOT IN (
      SELECT conname FROM pg_constraint WHERE conrelid = 'competition_results'::regclass)`);
  for (const { indexname } of indexes) {
    await run(`DROP INDEX "${indexname}"`);
  }
  const ago = `s * ${(150_000 / showsMade).toFixed(4)}::float8 * interval '1 minute'`;
  await step(
    'results',
    `INSERT INTO "competition_results"
      ("id","score","placement","discipline","runDate","showName","prizeWon","horsePointsAwarded",
       "scoreInputs","horseId","showId","entrantUserId","createdAt")
     SELECT 1000000 + row_number() OVER (ORDER BY s DESC, g, k), 100 - p,
       CASE WHEN (g * 13 + k) % 300 = 7 THEN NULL ELSE p END,
       d.name, now() - ${ago}, 'Measure show ' || s,
       CASE WHEN p <= 3 THEN 40 * (4 - p) + CASE WHEN (g + k) % ${process.env.MEASURE_CENTS ? 3 : 97} = 0 THEN ${Number(process.env.MEASURE_CENTS || 0.5)} ELSE 0 END ELSE 0 END,
       CASE WHEN p <= 3 THEN 10 * (4 - p) ELSE 0 END,
       '${inputs}'::jsonb, 1000000 + g, 1000000 + s,
       CASE WHEN (g * 7 + k) % 200 = 3 THEN NULL
            WHEN g % 10 = 1 AND k % 2 = 0 THEN 'm' || (1 + (g * 3) % ${playersMade})
            ELSE h."userId" END,
       now() - ${ago}
     FROM (
       SELECT g, k, ((g::bigint * 7919 + k * 811) % ${showsMade})::int AS s, 1 + (g * 31 + k * 17 + g / 97) % 10 AS p
       FROM generate_series(1, ${horsesMade}) g,
         LATERAL generate_series(1, CASE WHEN g % 50 = 0 THEN 138 WHEN g % 5 = 0 THEN 14 ELSE 2 + g % 3 END) k
     ) x
     JOIN "horses" h ON h.id = 1000000 + x.g
     JOIN "measureDisciplines" d ON d.n = 1 + x.s % ${disciplines.length}
     ORDER BY s DESC, g, k`,
  );
  await Promise.all(indexes.map(({ indexname, indexdef }) => step(`index ${indexname}`, indexdef)));
  // The game's own new results must get higher ids than these.
  await run(`SELECT setval(pg_get_serial_sequence('competition_results', 'id'),
    (SELECT MAX("id") FROM "competition_results"))`);
  // Twenty shows are still paying.
  await run(
    'UPDATE "shows" SET "stagedOrdering" = \'[]\'::jsonb WHERE id BETWEEN 1000001 AND 1000020',
  );

  // The settlements of the trial add to these; as late in a month, they are full.
  for (const [category, value, some] of [
    ['shows', '100 + h.id % 19', 'TRUE'],
    ['wins', '1 + h.id % 60', 'h.id % 10 <> 0'],
    ['earnings', '1 + (h.id * 31) % 5000', 'h.id % 6 <> 0'],
    ['points', '1 + (h.id * 17) % 3000', 'h.id % 6 <> 0'],
  ]) {
    await step(
      `monthly ${category}`,
      `INSERT INTO "horse_monthly_totals" ("month", "category", "horseId", "value")
       SELECT '${month}', '${category}', h.id, ${value} FROM "horses" h WHERE ${some} ORDER BY random()`,
    );
  }
  for (const [category, value] of [
    ['shows', '100 + length(u.id) * 7'],
    ['wins', '1 + u.xp % 60'],
    ['earnings', '1 + u.xp * 3'],
    ['xp', '1 + u.xp % 300'],
  ]) {
    await run(`INSERT INTO "player_monthly_totals" ("month", "category", "playerId", "value")
      SELECT '${month}', '${category}', u.id, ${value} FROM "User" u`);
  }
  const club = await prisma.club.create({
    data: { name: 'Measure club', type: 'discipline', category: disciplines[0], description: 'x' },
  });
  await run(`INSERT INTO "Club" SELECT (jsonb_populate_record(NULL::"Club", to_jsonb(c) || jsonb_build_object(
    'id', 1000000 + g, 'name', 'Measure club ' || g))).* FROM "Club" c, generate_series(1, 150) g WHERE c.id = ${club.id}`);
  await run(`INSERT INTO "ClubMembership" ("clubId", "userId")
    SELECT 1000000 + 1 + (g * k) % 150, 'm' || g FROM generate_series(1, ${playersMade}) g, generate_series(1, 2) k
    ON CONFLICT DO NOTHING`);
  // Fifty friends for each of the first hundred players.
  await run(`INSERT INTO "friendships" ("playerAId", "playerBId", "requestedById", "status", "requestedAt", "friendsSince", "updatedAt")
    SELECT LEAST(a, b), GREATEST(a, b), a, 'friends', now(), now(), now() FROM (
      SELECT 'm' || g AS a, 'm' || (1 + (g - 1 + k) % 100) AS b
      FROM generate_series(1, 100) g, generate_series(1, 25) k) p`);
  await run('VACUUM ANALYZE');

  const [counted] = await prisma.$queryRawUnsafe(`SELECT
    (SELECT COUNT(*)::int FROM "horses") AS horses,
    (SELECT COUNT(*)::int FROM "User") AS players,
    (SELECT COUNT(*)::int FROM "shows") AS shows,
    (SELECT COUNT(*)::int FROM "competition_results") AS results,
    (SELECT COUNT(*)::int FROM "competition_results" WHERE "entrantUserId" IS NULL) AS "noEntrant",
    (SELECT COUNT(*)::int FROM "competition_results" WHERE "createdAt" < '2026-10-23 09:11:30') AS "beforeTracked",
    (SELECT COUNT(*)::int FROM "competition_results" r JOIN "shows" s ON s.id = r."showId"
      WHERE s."stagedOrdering" IS NOT NULL) AS "unsettledResults",
    (SELECT COUNT(*)::int FROM "horses" WHERE "userId" = 'm1') AS "viewerHorses",
    pg_size_pretty(pg_relation_size('horses')) AS "horsesTable",
    pg_size_pretty(pg_relation_size('competition_results')) AS "resultsTable",
    version() AS version`);
  say(`data ${JSON.stringify(counted)}`);
  const settings = await prisma.$queryRawUnsafe(
    `SELECT name, setting, unit FROM pg_settings WHERE name IN ('shared_buffers','work_mem','jit',
     'max_parallel_workers_per_gather','random_page_cost','effective_cache_size','max_connections')`,
  );
  say(`settings ${settings.map(s => `${s.name}=${s.setting}${s.unit ?? ''}`).join(' ')}`);
  return { disciplines };
}
