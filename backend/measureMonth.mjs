// THROWAWAY (Equoria-x9bpf): the monthly boards in a month written the game's way, day by day,
// with autovacuum on and eleven past months in the table. Disposable database; never lands.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { seed, say, run, bulk, prisma, month } from './measureSeed.mjs';

const { inOneSnapshot, loadBoard, loadYourClubs } =
  await import('./modules/leaderboards/services/boardService.mjs');
const { loadOwnHorseStandings } =
  await import('./modules/leaderboards/services/ownHorseStandings.mjs');
const { horsePageSql, ownPlacesSql } =
  await import('./modules/leaderboards/services/horseBoardQueries.mjs');

const read = sql => prisma.$queryRawUnsafe(sql);
// For the procedures that commit as they go, and for plans: psql, outside any transaction.
const psqlUrl = process.env.DATABASE_URL.split('?')[0];
const psql = input =>
  execFileSync('psql', [psqlUrl, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], {
    input,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const since = start => ((performance.now() - start) / 1000).toFixed(1);

const { disciplines } = await seed();
const discipline = disciplines[0];
const mine = (await prisma.horse.findMany({ where: { userId: 'm1' }, select: { id: true } })).map(
  horse => horse.id,
);

const pastMonths = [];
{
  let [year, number] = month.split('-').map(Number);
  for (let i = 0; i < 11; i++) {
    number -= 1;
    if (number === 0) {
      number = 12;
      year -= 1;
    }
    pastMonths.unshift(`${year}-${String(number).padStart(2, '0')}`);
  }
}

// What a horse and a player hold at the end of a 30-day month: the heaviest month, every horse
// with rows, as measured before. Shows are 200 to 218, so from day 15 every horse has the 100
// shows the win % lists ask for.
await run('TRUNCATE "horse_monthly_totals", "player_monthly_totals"');
await run(`CREATE TABLE "measureEnd" AS
  SELECT (h.id::bigint * 7919 % 300)::int AS "slice", h.id AS "horseId", c.category,
         c.value::int AS "value"
  FROM "horses" h CROSS JOIN LATERAL (VALUES
    ('shows', 200 + h.id % 19, TRUE),
    ('wins', 1 + h.id % 60, h.id % 10 <> 0),
    ('earnings', 1 + (h.id * 31) % 5000, h.id % 6 <> 0),
    ('points', 1 + (h.id * 17) % 3000, h.id % 6 <> 0),
    ('disciplineWins:${discipline.replaceAll("'", "''")}', 1 + h.id % 9, h.id % 3 = 0)
  ) AS c(category, value, held) WHERE c.held`);
await run('CREATE INDEX ON "measureEnd" ("slice")');
await run(`CREATE TABLE "measurePlayerEnd" AS
  SELECT u.id AS "playerId", c.category, c.value::int AS "value"
  FROM "User" u CROSS JOIN LATERAL (VALUES
    ('shows', 100 + length(u.id) * 7), ('wins', 1 + u.xp % 60),
    ('earnings', 1 + u.xp * 3), ('xp', 1 + u.xp % 300)
  ) AS c(category, value)`);
await run('ANALYZE "measureEnd"');

// Eleven settled months. Their indexes are built afterwards, to save the job's time.
{
  const start = performance.now();
  const indexes = await read(`SELECT indexname, indexdef FROM pg_indexes
    WHERE tablename = 'horse_monthly_totals' AND indexname NOT IN (
      SELECT conname FROM pg_constraint WHERE conrelid = 'horse_monthly_totals'::regclass)`);
  for (const { indexname } of indexes) {
    await run(`DROP INDEX "${indexname}"`);
  }
  for (const past of pastMonths) {
    await bulk(`INSERT INTO "horse_monthly_totals" ("month", "category", "horseId", "value")
      SELECT '${past}', "category", "horseId", "value" FROM "measureEnd" ORDER BY random()`);
    await run(`INSERT INTO "player_monthly_totals" ("month", "category", "playerId", "value")
      SELECT '${past}', "category", "playerId", "value" FROM "measurePlayerEnd"`);
  }
  for (const { indexdef } of indexes) {
    await bulk(indexdef);
  }
  await run('VACUUM (ANALYZE) "horse_monthly_totals"');
  await run('VACUUM (ANALYZE) "player_monthly_totals"');
  say(`history: 11 months in ${since(start)} s`);
}

// The game's writes (utils/monthlyTotals.mjs): upserts that add to a row, one transaction per
// group of horses, the horses of a group spread over the whole stable. Foreign keys checked.
psql(`CREATE PROCEDURE "measurePass"(p_month text, p_from int, p_to int) LANGUAGE plpgsql AS $$
  BEGIN
    FOR s IN 0..299 LOOP
      INSERT INTO "horse_monthly_totals" ("month", "category", "horseId", "value")
      SELECT p_month, e."category", e."horseId", e."value" * p_to / 30 - e."value" * p_from / 30
      FROM "measureEnd" e
      WHERE e."slice" = s AND e."value" * p_to / 30 > e."value" * p_from / 30
      ORDER BY e."horseId", e."category"
      ON CONFLICT ("month", "category", "horseId")
      DO UPDATE SET "value" = "horse_monthly_totals"."value" + EXCLUDED."value";
      COMMIT;
    END LOOP;
    FOR s IN 0..29 LOOP
      INSERT INTO "player_monthly_totals" ("month", "category", "playerId", "value")
      SELECT p_month, e."category", e."playerId", e."value" * p_to / 30 - e."value" * p_from / 30
      FROM "measurePlayerEnd" e
      WHERE abs(hashtext(e."playerId")::bigint) % 30 = s
        AND e."value" * p_to / 30 > e."value" * p_from / 30
      ORDER BY e."playerId", e."category"
      ON CONFLICT ("month", "category", "playerId")
      DO UPDATE SET "value" = "player_monthly_totals"."value" + EXCLUDED."value";
      COMMIT;
    END LOOP;
  END $$;`);
// One more show's worth on the rows of some of the horses (slices p_from to p_to - 1).
psql(`CREATE PROCEDURE "measureTouch"(p_month text, p_from int, p_to int) LANGUAGE plpgsql AS $$
  BEGIN
    FOR s IN p_from..p_to - 1 LOOP
      UPDATE "horse_monthly_totals" t SET "value" = t."value" + 1 FROM "measureEnd" e
      WHERE e."slice" = s AND t."month" = p_month AND t."category" = e."category"
        AND t."horseId" = e."horseId";
      COMMIT;
    END LOOP;
    IF p_to = 300 THEN
      UPDATE "player_monthly_totals" SET "value" = "value" + 1 WHERE "month" = p_month;
    END IF;
  END $$;`);
await run('CREATE EXTENSION IF NOT EXISTS pg_visibility');

// Waits until autovacuum has done whatever its own rule asks for (naptime is 1 s in this job).
async function settle() {
  const start = performance.now();
  let idle = 0;
  while (idle < 4 && performance.now() - start < 300_000) {
    await sleep(1000);
    const [{ busy }] = await read(
      'SELECT count(*)::int AS busy FROM pg_stat_activity WHERE backend_type = \'autovacuum worker\'',
    );
    idle = busy === 0 ? idle + 1 : 0;
  }
  return since(start);
}

async function tableState(label) {
  const [s] = await read(`SELECT
      (pg_relation_size('horse_monthly_totals') / 8192)::int AS "pages",
      (SELECT all_visible::int FROM pg_visibility_map_summary('horse_monthly_totals')) AS "allVisible",
      n_live_tup::int AS "live", n_dead_tup::int AS "dead",
      autovacuum_count::int AS "autovacuums", autoanalyze_count::int AS "autoanalyzes",
      vacuum_count::int AS "vacuums",
      pg_size_pretty(pg_total_relation_size('horse_monthly_totals')) AS "size"
    FROM pg_stat_user_tables WHERE relname = 'horse_monthly_totals'`);
  const [{ pages, visible }] = await read(`SELECT COUNT(*)::int AS "pages",
      COUNT(*) FILTER (WHERE v.all_visible)::int AS "visible"
    FROM (SELECT DISTINCT (t.ctid::text::point)[0]::int AS "page" FROM "horse_monthly_totals" t
          WHERE t."month" = '${month}') p
    JOIN pg_visibility_map('horse_monthly_totals') v ON v.blkno = p."page"`);
  say(
    `${label} table ${JSON.stringify({ ...s, monthPages: pages, monthPagesAllVisible: visible })}`,
  );
}

const boardOf = name => tx =>
  loadBoard(name, 'monthly', { take: 100, skip: 0 }, { discipline, month, tx });
const ownOf = name => tx =>
  loadOwnHorseStandings(name, 'monthly', mine, { month, discipline, client: tx });
const horseNames = [
  'horsePoints',
  'horseEarnings',
  'horseWins',
  'horseWinPercentage',
  'discipline',
];
const asked = { period: 'monthly', month, discipline };
const reads = [
  ...horseNames.flatMap(name => [
    [`board ${name}`, boardOf(name), () => horsePageSql(name, asked, { take: 100, skip: 0 })],
    [`own ${name}`, ownOf(name), () => ownPlacesSql(name, asked, mine)],
  ]),
  ...['playerXp', 'playerEarnings', 'playerWins', 'playerWinPercentage', 'clubWins'].map(name => [
    `board ${name}`,
    boardOf(name),
  ]),
  ['your clubs', tx => loadYourClubs('m1', 'monthly', { month, client: tx })],
];

// The generic plan the game uses (force_generic_plan) is only shown for a prepared statement:
// EXPLAIN with bound values would plan for the month, which the game does not.
const literal = value => {
  if (typeof value === 'number' || typeof value === 'bigint') {
    return String(value);
  }
  const text = Array.isArray(value) ? `{${value.join(',')}}` : String(value);
  return `'${text.replaceAll("'", "''")}'`;
};
function explain(label, query) {
  try {
    const plan = psql(`SET jit = off;
SET plan_cache_mode = force_generic_plan;
PREPARE measured AS ${query.text};
EXPLAIN (ANALYZE, BUFFERS) EXECUTE measured(${query.values.map(literal).join(', ')});
`);
    appendFileSync('plans.txt', `\n=== ${label}\n${plan}`);
    const fetches = [...plan.matchAll(/Heap Fetches: (\d+)/g)].reduce(
      (a, m) => a + Number(m[1]),
      0,
    );
    const buffers = plan.match(/Buffers: shared hit=(\d+)(?: read=(\d+))?/);
    const time = plan.match(/Execution Time: ([\d.]+)/);
    return {
      fetches,
      hit: Number(buffers?.[1] ?? 0),
      readPages: Number(buffers?.[2] ?? 0),
      explained: Math.round(Number(time?.[1] ?? 0)),
    };
  } catch (error) {
    say(`PLAN FAILED ${label}: ${String(error.stderr ?? error.message).slice(0, 400)}`);
    return {};
  }
}

const results = [];
const states = [];
const rounds = 5;

async function measure(day, state) {
  const label = `day ${day} ${state}`;
  states.push(label);
  await run('CHECKPOINT');
  await tableState(label);
  for (const [name, work, sqlOf] of reads) {
    // The plan first, so its heap fetches are of the state before any timed read.
    const plan = sqlOf ? explain(`${label} | ${name}`, sqlOf()) : {};
    try {
      const times = [];
      let answer;
      for (let round = 0; round <= rounds; round++) {
        const start = performance.now();
        answer = await inOneSnapshot(work);
        if (round > 0) {
          times.push(performance.now() - start);
        }
      }
      times.sort((a, b) => a - b);
      const median = Math.round(times[Math.floor(rounds / 2)]);
      const rows = Array.isArray(answer) ? answer.length : answer.entries.length;
      const total = Array.isArray(answer) ? '' : ` of ${answer.total}`;
      results.push({ label, name, median });
      say(
        `${label} | ${name} | median ${median} ms (${Math.round(times[0])}-${Math.round(times.at(-1))}) | rows ${rows}${total} | ${JSON.stringify(plan)}`,
      );
    } catch (error) {
      // The game gives a read 5 seconds, then refuses it.
      results.push({ label, name, median: 'REFUSED' });
      say(`${label} | ${name} | REFUSED ${String(error.message).slice(-300)}`);
    }
  }
}

const vacuum = async () => {
  await run('VACUUM (ANALYZE) "horse_monthly_totals"');
  await run('VACUUM (ANALYZE) "player_monthly_totals"');
};
const touch = (from, to) => psql(`CALL "measureTouch"('${month}', ${from}, ${to});`);

let written = 0;
for (const [day, passes] of [
  [1, [1]],
  [3, [2, 3]],
  [15, [9, 15]],
  [30, [22, 30]],
]) {
  const start = performance.now();
  for (const to of passes) {
    psql(`CALL "measurePass"('${month}', ${written}, ${to});`);
    written = to;
    await settle();
  }
  say(`day ${day}: written and settled in ${since(start)} s`);
  await measure(day, 'A as written');
  await vacuum();
  await measure(day, 'B vacuumed');
  if (day === 30) {
    touch(0, 3);
    await settle();
    await measure(day, '1% of horses changed');
    touch(3, 15);
    await settle();
    await measure(day, '5% of horses changed');
    touch(15, 300);
  } else {
    touch(0, 300);
  }
  await settle();
  await measure(day, 'C every row changed');
  // Each table as it goes, so a job cut short still tells what it measured.
  say(`TABLE after day ${day} (median ms)`);
  const columns = states.filter(state => state.startsWith(`day ${day} `));
  say(`| read | ${columns.join(' ; ')} |`);
  for (const [name] of reads) {
    const row = columns.map(
      state => results.find(result => result.label === state && result.name === name)?.median,
    );
    say(`| ${name} | ${row.join(' | ')} |`);
  }
}

await tableState('end');
await prisma.$disconnect();
process.exit(0);
