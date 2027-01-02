// THROWAWAY (Equoria-yaagy.7): the trial of stored career totals. Today, way A (totals written at
// settlement) and way B (a nightly fold and the results after the mark), on one machine and one
// synthetic database. Run trialCopies.mjs first. Never lands.
import { appendFileSync } from 'node:fs';
import os from 'node:os';
import { seed, say, run, prisma, month, scale, playersMade } from './trialSeed.mjs';
import { addToTotals, addAtSettlement, tableStatements, totalTables } from './trialSql.mjs';

const { Prisma } = await import('../packages/database/prismaClient.mjs');
const { sql } = Prisma;
const part = process.env.MEASURE_PART;
const does = name => part === name || part === 'all';
const problems = [];

say(
  `machine runner=${process.env.RUNNER_NAME} image=${process.env.ImageOS}-${process.env.ImageVersion} ` +
    `host=${os.hostname()} cpu="${os.cpus()[0].model}" cores=${os.cpus().length} ` +
    `memory=${Math.round(os.totalmem() / 2 ** 30)}GB node=${process.version} part=${part} scale=${scale}`,
);

const ways = {};
for (const [way, suffix] of [
  ['today', ''],
  ['A', 'TrialA'],
  ['B', 'TrialB'],
  ['AOnce', 'TrialAOnce'],
  ['BOnce', 'TrialBOnce'],
]) {
  const load = file => import(`./modules/leaderboards/services${suffix}/${file}.mjs`);
  ways[way] = {
    ...(await load('boardService')),
    ...(await load('boardRecords')),
    ...(await load('horseBoardQueries')),
    ...(await load('ownHorseStandings')),
    ...(await import(`./modules/leaderboards/controllers${suffix}/boardsController.mjs`)),
  };
}
const { clearAllCache } = await import('./utils/cacheHelper.mjs');

const { disciplines } = await seed();
const discipline = disciplines[0];
for (const statement of tableStatements) {
  await run(statement);
}

// --- the state of the tables -------------------------------------------------------------------

const maxId = async () =>
  (await prisma.$queryRaw`SELECT MAX("id")::int AS "id" FROM "competition_results"`)[0].id;

/** With the index the two ways need on horses, or without it, as today. */
let indexed = false;
const useIndex = async on => {
  if (on === indexed) {
    return;
  }
  await run(
    on
      ? 'CREATE INDEX "trialHorsesOwner" ON "horses" ("userId", "id", "totalEarnings")'
      : 'DROP INDEX "trialHorsesOwner"',
  );
  indexed = on;
};

const replica = work =>
  prisma.$transaction(
    async tx => {
      await tx.$executeRawUnsafe("SET LOCAL session_replication_role = 'replica'");
      return work(tx);
    },
    { timeout: 900_000, maxWait: 900_000 },
  );
const tidy = async () => {
  for (const table of [...totalTables, 'careerTotalsMark']) {
    await run(`VACUUM ANALYZE "${table}"`);
  }
};
const empty = async tx => {
  await tx.$executeRawUnsafe(`TRUNCATE ${totalTables.map(t => `"${t}"`).join(', ')}`);
};

let state = 'none';
/** The totals counted up to `n` results before the newest; way A is right only at 0. */
const setAfter = async n => {
  const newest = await maxId();
  const mark = newest - n;
  await replica(async tx => {
    await empty(tx);
    await addToTotals(tx, 0, mark);
  });
  await tidy();
  const [{ count }] = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS "count" FROM "competition_results" WHERE "id" > ${mark}::int`;
  state = String(count);
  say(`state: ${count} results after the mark`);
};

// --- timing and comparing ----------------------------------------------------------------------

const round = ms => Math.round(ms);
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
/** One warm-up and five runs. */
const time = async (label, way, work, extra = '') => {
  await useIndex(way !== 'today');
  try {
    const times = [];
    for (let i = 0; i < 6; i++) {
      const start = performance.now();
      await work();
      times.push(performance.now() - start);
    }
    const kept = times.slice(1);
    say(
      `TIME | ${part} | ${label} | ${way} | after ${state} | median ${round(median(kept))} | ` +
        `worst ${round(Math.max(...kept))}${extra}`,
    );
  } catch (error) {
    const text = error.message.replace(/\s+/g, ' ').slice(-200);
    say(`TIME | ${part} | ${label} | ${way} | after ${state} | FAILED ${text}`);
    problems.push(`${label} ${way} ${state}: failed`);
  }
};
/** A read of one way in one snapshot, as the game reads. */
const inSnapshot = (way, read) => () => ways[way].inOneSnapshot(read);

const todays = new Map();
/** Keeps today's answer under `label`, or compares another way's with it. */
const same = async (label, way, answer) => {
  await useIndex(way !== 'today');
  globalThis.trialTimeout = 120_000;
  const rows = await answer(ways[way]);
  globalThis.trialTimeout = undefined;
  const text = JSON.stringify(rows);
  if (way === 'today') {
    todays.set(label, text);
    return;
  }
  const was = todays.get(label);
  const ok = text === was;
  const count = Array.isArray(rows) ? rows.length : 1;
  say(`SAME | ${label} | ${way} | after ${state} | ${ok} | ${count} rows`);
  if (!ok) {
    // Today's own sums of cents end in other digits from one read to the next (float8).
    const cents = answer =>
      answer.replace(/\d+\.\d{3,}/g, value => String(Number(Number(value).toFixed(2))));
    const centsOk = cents(text) === cents(was);
    say(`TO THE CENT | ${label} | ${way} | after ${state} | ${centsOk}`);
    if (!centsOk) {
      problems.push(`${label} ${way} ${state}: differs`);
    }
    let i = 0;
    while (i < text.length && text[i] === was[i]) {
      i += 1;
    }
    say(`DIFFERENCE today ...${was.slice(Math.max(0, i - 200), i + 200)}...`);
    say(`DIFFERENCE ${way} ...${text.slice(Math.max(0, i - 200), i + 200)}...`);
  }
};

const explain = async (label, way, query) => {
  await useIndex(way !== 'today');
  const plan = await ways[way].inOneSnapshot(tx =>
    tx.$queryRaw(sql`EXPLAIN (ANALYZE, BUFFERS) ${query}`),
  );
  const text = plan
    .map(r => r['QUERY PLAN'].replace(/\{[\d,]{60,}\}/g, '{ids}').slice(0, 250))
    .join('\n');
  appendFileSync('plans.txt', `\n=== ${label} ${way} after ${state}\n${text}\n`);
};

// --- what is read ------------------------------------------------------------------------------

const window = { take: 100, skip: 0 };
const everything = { take: 2_000_000_000, skip: 0 };
const overall = { period: 'overall', month };
const playerBoards = ['playerEarnings', 'playerWins', 'playerWinPercentage', 'clubWins'];
const horseBoardNames = [
  'horsePoints',
  'horseEarnings',
  'horseWins',
  'horseWinPercentage',
  'discipline',
];

const horsesOf = async ids =>
  (await prisma.horse.findMany({ where: { userId: { in: ids } }, select: { id: true } }))
    .map(h => h.id)
    .sort((a, b) => a - b);
const groupOf = async viewer => {
  const rows = await prisma.$queryRaw`SELECT "playerAId" a, "playerBId" b FROM "friendships"
    WHERE ${viewer} IN ("playerAId", "playerBId")`;
  return [viewer, ...rows.map(({ a, b }) => (a === viewer ? b : a)).sort()];
};
const mine = await horsesOf(['m1']);
const group = await groupOf('m1');
say(
  `viewer: ${mine.length} horses, group ${group.length} players with ${(await horsesOf(group)).length} horses`,
);
// Many horses to place: heavy careers, those near 100 shows, and any.
const sample = (
  await prisma.$queryRawUnsafe(`
    (SELECT id FROM "horses" WHERE id > 1000000 AND (id - 1000000) % 50 = 0 ORDER BY md5(id::text) LIMIT 1500)
    UNION (SELECT id FROM "horses" WHERE id > 1000000 ORDER BY md5(id::text || 'x') LIMIT 1500)`)
)
  .map(r => r.id)
  .sort((a, b) => a - b);

const wholeBoard = (name, playerIds) => way =>
  way.inOneSnapshot(tx =>
    playerIds
      ? tx.$queryRaw(way.pageSql(name, { ...overall, playerIds }, everything))
      : tx.$queryRaw(sql`SELECT "subjectId", "value"::float8 AS "value", "wins", "shows"
          FROM (${way.boards[name].records('overall', {})}) b ORDER BY "value" DESC, "subjectId"`),
  );
const wholeWinShare = playerIds => way =>
  way.inOneSnapshot(tx =>
    tx.$queryRaw(way.horsePageSql('horseWinPercentage', { ...overall, playerIds }, everything)),
  );
const placesOfWinShare = (ids, playerIds) => way =>
  way.inOneSnapshot(tx =>
    tx.$queryRaw(way.ownPlacesSql('horseWinPercentage', { ...overall, playerIds }, ids)),
  );

const playerAnswers = async way => {
  for (const name of playerBoards) {
    await same(`whole ${name}`, way, wholeBoard(name));
  }
  await same('your clubs of 20', way, async w => {
    const clubs = await w.inOneSnapshot(tx =>
      w.loadClubsOf(
        Array.from({ length: 20 }, (_, i) => `m${i + 1}`),
        'overall',
        { month, client: tx },
      ),
    );
    return [...clubs];
  });
  await same('your rankings of m1 m7', way, async w => [
    await w.loadPlayerStandings('m1'),
    await w.loadPlayerStandings('m7'),
  ]);
};
const horseAnswers = async way => {
  await same('whole horseWinPercentage', way, wholeWinShare());
  await same('own horseWinPercentage of m1', way, placesOfWinShare(mine));
  await same('own horseWinPercentage of 3000', way, placesOfWinShare(sample));
};
const viewers = ['m1', 'm2', 'm13', 'm40', 'm77', 'm100'];
const friendAnswers = async way => {
  for (const viewer of viewers) {
    const ids = await groupOf(viewer);
    for (const name of playerBoards.slice(0, 3)) {
      await same(`friends ${viewer} ${name}`, way, wholeBoard(name, ids));
    }
    await same(`friends ${viewer} horseWinPercentage`, way, wholeWinShare(ids));
    const own = await horsesOf([viewer]);
    await same(`friends ${viewer} own`, way, placesOfWinShare(own, ids));
  }
};

/** Way A only with nothing after the mark: its totals are complete then. */
const steps = [0, 10_000, 45_000, 90_000, 300_000].map(n => Math.round(n * scale));
const waysAt = n => (n === 0 ? ['today', 'A', 'B', 'AOnce', 'BOnce'] : ['today', 'B', 'BOnce']);

// --- player and club boards ---------------------------------------------------------------------

if (does('players')) {
  for (const n of steps) {
    await setAfter(n);
    for (const way of waysAt(n)) {
      await playerAnswers(way);
    }
    for (const name of playerBoards) {
      for (const way of waysAt(n)) {
        await time(
          `board ${name}`,
          way,
          inSnapshot(way, tx => ways[way].loadBoard(name, 'overall', window, { month, tx })),
        );
      }
    }
    for (const way of waysAt(n)) {
      await time(
        'your clubs',
        way,
        inSnapshot(way, tx => ways[way].loadYourClubs('m1', 'overall', { client: tx })),
      );
      await time('your rankings', way, () => ways[way].loadPlayerStandings('m1'));
    }
    for (const way of waysAt(n).slice(1)) {
      await explain(
        'board playerEarnings',
        way,
        ways[way].pageSql('playerEarnings', overall, window),
      );
    }
  }
}

// --- horse boards -------------------------------------------------------------------------------

const ownList = (way, name, playerIds) =>
  inSnapshot(way, tx =>
    ways[way].loadOwnHorseStandings(name, 'overall', mine, {
      month,
      discipline,
      playerIds,
      client: tx,
    }),
  );
const boardPage = (way, name, playerIds, skip = 0) =>
  inSnapshot(way, tx =>
    ways[way].loadBoard(name, 'overall', { take: 100, skip }, { month, discipline, playerIds, tx }),
  );
/** A board neither way changes, read as it is with and without the new index on horses. */
const unchanged = async (label, work) => {
  await time(label, 'today', work('today'));
  // Way A's copy reads these the same; it brings the index with it.
  await time(label, 'A', work('A'), ' | unchanged query, index on horses');
};

if (does('horses')) {
  for (const name of [...horseBoardNames.filter(b => b !== 'horseWinPercentage'), 'playerXp']) {
    await unchanged(`board ${name}`, way => boardPage(way, name));
    if (name !== 'playerXp') {
      const deep = Math.round((name === 'discipline' ? 3_000 : 100_000) * scale);
      await unchanged(`board ${name} from ${deep}`, way => boardPage(way, name, undefined, deep));
      await unchanged(`own ${name}`, way => ownList(way, name));
    }
  }
  const deep = Math.round(3_000 * scale);
  for (const n of steps) {
    await setAfter(n);
    for (const way of waysAt(n)) {
      await horseAnswers(way);
    }
    for (const way of waysAt(n)) {
      await time('board horseWinPercentage', way, boardPage(way, 'horseWinPercentage'));
    }
    for (const way of waysAt(n)) {
      await time(
        `board horseWinPercentage from ${deep}`,
        way,
        boardPage(way, 'horseWinPercentage', undefined, deep),
      );
    }
    for (const way of waysAt(n)) {
      await time('own horseWinPercentage', way, ownList(way, 'horseWinPercentage'));
    }
    await explain(
      'board horseWinPercentage',
      'B',
      ways.B.horsePageSql('horseWinPercentage', overall, window),
    );
  }
}

// --- friends, and 60 at once --------------------------------------------------------------------

const reasons = new Map();
const plainTransaction = prisma.$transaction.bind(prisma);
prisma.$transaction = (...args) =>
  plainTransaction(...args).catch(error => {
    const why = `${error.code} ${error.message.replace(/\s+/g, ' ').replace(/\d+/g, 'N').slice(-150)}`;
    reasons.set(why, (reasons.get(why) ?? 0) + 1);
    throw error;
  });
const crowdAnswers = new Map();
/** 60 players ask for their Friends board at the same moment; `bodies` keeps what they got. */
const crowd = async (name, way) => {
  await useIndex(way !== 'today');
  const lasts = [];
  reasons.clear();
  let refused = 0;
  let bodies;
  for (let turn = 0; turn < 6; turn++) {
    await clearAllCache();
    const start = performance.now();
    const answers = await Promise.all(
      Array.from({ length: 60 }, async (_, i) => {
        const res = {
          code: 200,
          status(code) {
            this.code = code;
            return this;
          },
          json(body) {
            this.body = body;
            return this;
          },
        };
        await ways[way].boardHandler(
          { params: { board: name }, query: { scope: 'friends' }, user: { id: `m${i + 1}` } },
          res,
        );
        return { code: res.code, body: res.body, ms: performance.now() - start };
      }),
    );
    if (turn > 0) {
      lasts.push(Math.max(...answers.map(a => a.ms)));
      refused += answers.filter(a => a.code !== 200).length;
    }
    bodies = answers.map(a => a.body);
  }
  say(
    `CROWD | friends ${name} | ${way} | after ${state} | last answer median ${round(median(lasts))} | ` +
      `worst ${round(Math.max(...lasts))} | refused ${refused} of 300`,
  );
  for (const [why, count] of reasons) {
    say(
      `REFUSED | friends ${name} | ${way} | after ${state} | ${count} times, warm-up included | ${why}`,
    );
  }
  if (way === 'today') {
    crowdAnswers.set(name, bodies);
  } else {
    const given = bodies
      .map((body, i) => [body, crowdAnswers.get(name)[i]])
      .filter(([b]) => b.success);
    const equal = given.filter(([b, was]) => JSON.stringify(b) === JSON.stringify(was)).length;
    say(
      `GIVEN | friends ${name} | ${way} | after ${state} | ${equal} equal of ${given.length} given`,
    );
  }
  return bodies;
};

/** Today's Friends Earnings read for two viewers of one group: does today agree with itself? */
if (does('friends')) {
  const shared = async viewer =>
    new Map(
      (await wholeBoard('playerEarnings', await groupOf(viewer))(ways.today)).map(r => [
        r.subjectId,
        r.value,
      ]),
    );
  await useIndex(false);
  const [one, two] = [await shared('m1'), await shared('m2')];
  const both = [...one.keys()].filter(id => two.has(id));
  const off = both.filter(id => one.get(id) !== two.get(id));
  const most = Math.max(0, ...off.map(id => Math.abs(one.get(id) - two.get(id))));
  say(
    `TODAY AGAINST TODAY | Friends of m1 and m2 | ${both.length} players in both | ${off.length} differ | by at most ${most}`,
  );
}

if (does('friends')) {
  const changed = ['playerEarnings', 'playerWins'];
  for (const n of steps) {
    await setAfter(n);
    for (const way of waysAt(n)) {
      await friendAnswers(way);
    }
    for (const name of changed) {
      for (const way of waysAt(n)) {
        await time(`friends board ${name}`, way, boardPage(way, name, group));
      }
    }
    if (n !== steps[1] && n !== steps[4]) {
      for (const name of changed) {
        for (const way of waysAt(n)) {
          const bodies = await crowd(name, way);
          await same(`crowd answers ${name}`, way, async () => bodies);
        }
      }
    }
  }
}

// --- the fold, and settling ---------------------------------------------------------------------

if (does('writes')) {
  await (
    await import('./trialWrites.mjs')
  ).default({
    ways,
    setAfter,
    maxId,
    replica,
    tidy,
    empty,
    useIndex,
    same,
    playerAnswers,
    horseAnswers,
    addAtSettlement,
    addToTotals,
    median,
    playersMade,
    problems,
  });
}

const size = await prisma.$queryRawUnsafe(
  ['horses', ...totalTables]
    .map(
      t => `SELECT '${t}' AS "table", COUNT(*)::int AS "rows",
      pg_size_pretty(pg_total_relation_size('"${t}"')) AS "size" FROM "${t}"`,
    )
    .join(' UNION ALL '),
);
say(`sizes ${JSON.stringify(size)}`);
const [moved] = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS "rows"
  FROM "horseEntrantPrizes" p JOIN "horses" h ON h."id" = p."horseId"
  WHERE p."entrantUserId" IS DISTINCT FROM h."userId"`);
say(`prize rows of someone other than the owner: ${moved.rows}`);
say(problems.length === 0 ? 'END no problem' : `END PROBLEMS ${JSON.stringify(problems)}`);
await prisma.$disconnect();
process.exit(problems.length === 0 ? 0 : 1);
