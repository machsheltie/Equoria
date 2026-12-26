/**
 * Equoria-y1ntp (owner ruling Q-DESK-934 A): the stable, the horse page and the show list are
 * ready in about one second on ordinary home internet, and a 100-horse stable is no slower than
 * a small one. Run it before a release (docs/devops-cicd.md, "Busy screen speed check").
 *
 * Three players with 1, 5 and 100 horses, otherwise alike, open each screen: the reads of the
 * table below, in the steps the browser sends them, to the real app over a real connection and
 * the local test database. No mocks.
 *
 * Ready time = the server's time + 50 ms for each step + the bytes it sent at 25 Mbit/s. One
 * warm-up, then five rounds; the middle one counts. It fails when
 *   1. a screen takes more than 1,000 ms for any player;
 *   2. the 100-horse player needs more database statements than the 1-horse or 5-horse player;
 *   3. a screen is more than 250 ms slower for 100 horses than for 5.
 *
 * It does not see drawing, pictures, the size of the page's own code, or Railway's speed (the
 * stable page's drawing is timed in a real browser by Equoria-7ho8q.6.10's own check).
 *
 * No total number of statements is fixed here: only the players are compared with each other.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes, randomInt } from 'node:crypto';
import http from 'node:http';
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';

let observedClient = null;
const appClientHandle = new Proxy(
  {},
  {
    get(_target, prop) {
      if (!observedClient) {
        return prop === '$disconnect' ? async () => {} : undefined;
      }
      const value = Reflect.get(observedClient, prop);
      return typeof value === 'function' ? value.bind(observedClient) : value;
    },
  },
);
globalThis.__prisma = appClientHandle;

const { default: prisma, PrismaClient } = await import('../../packages/database/prismaClient.mjs');
const { buildDatabaseUrl } = await import('../../packages/database/dbPoolConfig.mjs');
observedClient = new PrismaClient({
  datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
  log: [{ emit: 'event', level: 'query' }],
  errorFormat: 'minimal',
});
const { createQueryEventRecorder } = await import('./helpers/queryEventRecorder.mjs');
const recorder = createQueryEventRecorder(observedClient);

const { default: app } = await import('../app.mjs');
const { generateTestToken } = await import('../tests/helpers/authHelper.mjs');
const { createCleanupTracker } = await import('./helpers/failLoudCleanup.mjs');
const { testHorseData } = await import('./helpers/createTestHorse.mjs');
const { gameCalendarDate } = await import('../utils/gameTime.mjs');

// ── What each screen asks for ────────────────────────────────────────────────────────────────
// Each read: [address, what must be in the answer]. The second part keeps a refused or empty
// answer from counting as a fast screen. Reads of one step are sent together; a step starts
// when the one before it has answered. Check this table against the pages' hooks when they
// change.

/** Asked by every screen: the sign-in check, then what the menus around the page read. */
const signInStep = [[() => '/auth/profile', body => body.data?.user?.id]];
const layoutReads = [
  [() => '/auth/verification-status', body => body.data?.verified === true],
  [() => '/messages/unread-count', body => body.data?.count === 1],
  [() => '/users/me/game-notifications', body => body.data?.notifications?.length === 1],
  [() => '/avatar/catalog', body => typeof body.data?.ready === 'boolean'],
];
const wholeStable = [
  () => `/horses?t=${Date.now()}`,
  (body, player) => body.data?.length === player.size && !body.pageInfo?.hasMore,
];
const ownBarns = [() => '/custom-barns', body => body.data?.barns?.length === 1];
const riderAssignments = [() => '/riders/assignments', body => body.data?.length === 1];

const screens = {
  stable: [
    signInStep,
    [
      ...layoutReads,
      wholeStable,
      ownBarns,
      riderAssignments,
      [p => `/training/trainable/${p.id}`, (body, player) => body.data?.length === player.size],
      [() => '/stable-home', body => body.data?.enteredShows?.length === 1],
    ],
  ],
  showList: [
    signInStep,
    [
      ...layoutReads,
      wholeStable,
      ownBarns,
      [
        () => '/competition?page=1&limit=20&showType=ridden',
        body => body.data?.length === 20 && body.pagination?.currentPage === 1,
      ],
    ],
  ],
  // The player's own horse, on its first tab.
  horsePage: [
    signInStep,
    [
      ...layoutReads,
      [p => `/horses/${p.horseId}?t=${Date.now()}`, (body, player) => body.data?.id === player.horseId],
      [p => `/riders/user/${p.id}`, body => body.data?.length === 1],
    ],
    [
      riderAssignments,
      [p => `/horses/${p.horseId}/overview`, (body, player) => body.data?.id === player.horseId],
      [p => `/grooms/care/${p.horseId}`, (body, player) => body.data?.horseId === player.horseId],
      [() => '/trainers/assignments', body => body.data?.length === 1],
      [p => `/horses/${p.horseId}/staff-familiarity`, body => body.data?.relationships?.length === 3],
      [p => `/horses/${p.horseId}/xp`, body => body.success === true],
      [p => `/horses/${p.horseId}/competition-history`, body => body.competitions?.length > 0],
      [p => `/competition/active-types/${p.horseId}`, body => body.data?.activeDisciplineTypes?.length === 1],
      [p => `/training/status/${p.horseId}`, body => Object.keys(body.data ?? {}).length > 0],
    ],
  ],
};

// ── Limits and assumptions ───────────────────────────────────────────────────────────────────
const sizes = [1, 5, 100];
const readyLimitMs = 1000;
const hundredOverFiveLimitMs = 250;
/** Assumed for ordinary home internet: the time there and back, and the download speed. */
const stepNetworkMs = 50;
const bytesPerMs = 25_000_000 / 8 / 1000;
const measuredRounds = 5;

const statNames = [
  'precision',
  'strength',
  'speed',
  'agility',
  'intelligence',
  'stamina',
  'balance',
  'flexibility',
  'obedience',
  'focus',
];
const resultsPerHorse = 20;
const openShowCount = 25;
const bigShowEntries = 200;

const PREFIX = `TestFixture-y1ntp-${randomBytes(4).toString('hex')}`;
const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const showIds = [];
const staffIds = { rider: [], trainer: [], groom: [] };

// Registered in the order of deletion: what points at a row goes before the row.
cleanup.add(() => prisma.directMessage.deleteMany({ where: { recipientId: { in: userIds } } }), 'messages');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: staffIds.rider } } }), 'riders');
cleanup.add(() => prisma.trainer.deleteMany({ where: { id: { in: staffIds.trainer } } }), 'trainers');
cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: staffIds.groom } } }), 'grooms');
cleanup.add(() => prisma.customBarn.deleteMany({ where: { userId: { in: userIds } } }), 'barns');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

let server;
const agent = new http.Agent({ keepAlive: true });

// ── The players ──────────────────────────────────────────────────────────────────────────────

async function makeUser(label) {
  const user = await prisma.user.create({
    data: {
      email: `${PREFIX}-${label}@example.com`,
      username: `${PREFIX}-${label}`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Speed',
      lastName: 'Check',
      emailVerified: true,
    },
  });
  userIds.push(user.id);
  return { ...user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
}

/** `count` adult mares, fed and vetted today, created in one statement. */
async function makeHorses(userId, label, count) {
  const now = new Date();
  const template = await testHorseData(prisma, {
    name: `${PREFIX}-${label}`,
    sex: 'Mare',
    age: 5,
    healthStatus: 'Excellent',
    lastFedDate: now,
    lastVettedDate: gameCalendarDate(now),
    userId,
  });
  // Names and stats differ, so the answers do not compress far better than a real stable's.
  const rows = await prisma.horse.createManyAndReturn({
    data: Array.from({ length: count }, (_, i) => ({
      ...template,
      name: `${PREFIX}-${label}-${i}-${randomBytes(6).toString('hex')}`,
      ...Object.fromEntries(statNames.map(stat => [stat, randomInt(0, 101)])),
    })),
    select: { id: true },
  });
  const ids = rows.map(row => row.id).sort((a, b) => a - b);
  horseIds.push(...ids);
  return ids;
}

async function makeShows(label, count, data) {
  const rows = await prisma.show.createManyAndReturn({
    data: Array.from({ length: count }, (_, i) => ({
      name: `${PREFIX}-${label}-${i}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 20,
      entryFee: 0,
      prize: 0,
      ...data(i),
    })),
    select: { id: true, name: true, runDate: true },
  });
  showIds.push(...rows.map(row => row.id));
  return rows;
}

/**
 * A player with `size` horses. Whatever the size: one barn, one rider, one trainer and one
 * groom (all with the first horse), that horse entered in one open show, one notice, one
 * unread message; and `resultsPerHorse` past results for every horse.
 */
async function makePlayer(size, { senderId, pastShows, enteredShowId }) {
  const user = await makeUser(`player${size}`);
  const ids = await makeHorses(user.id, `p${size}`, size);
  const [horseId] = ids;

  const barn = await prisma.customBarn.create({ data: { userId: user.id, name: `${PREFIX}-barn` } });
  await prisma.horse.update({ where: { id: horseId }, data: { customBarnId: barn.id } });

  const person = { firstName: 'TestFixture', lastName: `Speed${size}`, userId: user.id };
  const rider = await prisma.rider.create({ data: { ...person, personality: 'gentle' } });
  staffIds.rider.push(rider.id);
  const trainer = await prisma.trainer.create({
    data: { ...person, personality: 'focused', speciality: 'Dressage' },
  });
  staffIds.trainer.push(trainer.id);
  const groom = await prisma.groom.create({
    data: { name: `${PREFIX}-groom${size}`, personality: 'gentle', userId: user.id },
  });
  staffIds.groom.push(groom.id);
  await prisma.riderAssignment.create({ data: { riderId: rider.id, horseId, userId: user.id } });
  await prisma.trainerAssignment.create({ data: { trainerId: trainer.id, horseId, userId: user.id } });
  await prisma.groomAssignment.create({ data: { groomId: groom.id, foalId: horseId, userId: user.id } });

  // How well the horse knows each of the three.
  await prisma.horseRiderRelationship.create({ data: { horseId, riderId: rider.id } });
  await prisma.horseTrainerRelationship.create({ data: { horseId, trainerId: trainer.id } });
  await prisma.groomHorseSynergy.create({ data: { horseId, groomId: groom.id } });

  await prisma.competitionResult.createMany({
    data: ids.flatMap(id =>
      pastShows.map((show, i) => ({
        horseId: id,
        showId: show.id,
        showName: show.name,
        discipline: 'Dressage',
        runDate: show.runDate,
        score: 50 + i,
        placement: (i % 4) + 1,
      })),
    ),
  });
  await prisma.showEntry.create({ data: { showId: enteredShowId, horseId, userId: user.id } });
  await prisma.notification.create({ data: { userId: user.id, type: 'foalBorn', payload: { horseId } } });
  await prisma.directMessage.create({
    data: { senderId, recipientId: user.id, subject: 'Speed check', content: 'Speed check' },
  });
  return { id: user.id, token: user.token, size, horseId };
}

// ── Asking ───────────────────────────────────────────────────────────────────────────────────

/** One GET as a browser sends it. The bytes are those that crossed the wire. */
function ask(player, path) {
  return new Promise((resolve, reject) => {
    const request = http.get(
      {
        agent,
        host: '127.0.0.1',
        port: server.address().port,
        path: `/api/v1${path}`,
        headers: { authorization: `Bearer ${player.token}`, 'accept-encoding': 'gzip, deflate, br' },
      },
      response => {
        const chunks = [];
        response.on('data', chunk => chunks.push(chunk));
        response.on('error', reject);
        response.on('end', () =>
          resolve({
            path,
            status: response.statusCode,
            encoding: response.headers['content-encoding'],
            wire: Buffer.concat(chunks),
          }),
        );
      },
    );
    request.on('error', reject);
  });
}

const decoders = { br: brotliDecompressSync, gzip: gunzipSync, deflate: inflateSync };
const bodyOf = ({ encoding, wire }) => JSON.parse(encoding ? decoders[encoding](wire) : wire);

/** Opens a screen once; only the waiting is timed, the answers are checked afterwards. */
async function openScreen(player, steps) {
  let serverMs = 0;
  let bytes = 0;
  const answers = [];
  for (const step of steps) {
    const started = performance.now();
    const arrived = await Promise.all(step.map(([path]) => ask(player, path(player))));
    serverMs += performance.now() - started;
    arrived.forEach((answer, i) => answers.push([answer, step[i][1]]));
    bytes += arrived.reduce((sum, answer) => sum + answer.wire.length, 0);
  }
  for (const [answer, holds] of answers) {
    const text = () => `${answer.path} for ${player.size} horses answered ${answer.status}`;
    if (answer.status !== 200) {
      throw new Error(`${text()}: ${answer.wire.toString().slice(0, 300)}`);
    }
    const body = bodyOf(answer);
    if (!holds(body, player)) {
      throw new Error(`${text()} without what the screen shows: ${JSON.stringify(body).slice(0, 300)}`);
    }
  }
  return { readyMs: serverMs + steps.length * stepNetworkMs + bytes / bytesPerMs, bytes };
}

// Signing in also stamps user_presence without waiting for it (stampLastActive in
// middleware/auth.mjs), so that write can land inside or outside a measured window.
const isScreenStatement = sql => !sql.startsWith('INSERT INTO "public"."user_presence"');

const middle = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** figures[screen][size] = { ms, bytes, statements } over the measured rounds. */
async function measureScreens(players) {
  const rounds = {};
  for (let round = 0; round <= measuredRounds; round += 1) {
    // Each round starts with another player, so none always goes first or last.
    const order = players.map((_, i) => players[(i + round) % players.length]);
    for (const [screen, steps] of Object.entries(screens)) {
      for (const player of order) {
        const { result, statements } = await recorder.measure(() => openScreen(player, steps));
        if (round === 0) {
          continue; // warm-up
        }
        const key = `${screen}/${player.size}`;
        (rounds[key] ??= []).push({ ...result, statements: statements.filter(isScreenStatement) });
      }
    }
  }
  return Object.fromEntries(
    Object.keys(screens).map(screen => [
      screen,
      Object.fromEntries(
        sizes.map(size => {
          const taken = rounds[`${screen}/${size}`];
          // The fewest of the rounds: a write made only now and then (at most once in some
          // minutes) is not counted, while a read per horse happens every time.
          const fewest = taken.reduce((a, b) => (b.statements.length < a.statements.length ? b : a));
          return [
            size,
            {
              ms: Math.round(middle(taken.map(each => each.readyMs))),
              all: taken.map(each => Math.round(each.readyMs)),
              bytes: fewest.bytes,
              statements: fewest.statements,
            },
          ];
        }),
      ),
    ]),
  );
}

/** The statements `many` sends more often than `few`, without their placeholders. */
function extraStatements(many, few) {
  const shape = sql => sql.replace(/\$\d+(,\$\d+)*/g, '?').slice(0, 160);
  const left = new Map();
  for (const sql of few) {
    left.set(shape(sql), (left.get(shape(sql)) ?? 0) + 1);
  }
  const extra = new Map();
  for (const sql of many) {
    const key = shape(sql);
    if (left.get(key) > 0) {
      left.set(key, left.get(key) - 1);
    } else {
      extra.set(key, (extra.get(key) ?? 0) + 1);
    }
  }
  return [...extra].map(([sql, times]) => `${times}x ${sql}`);
}

const print = line => process.stdout.write(`${line}\n`);

/** Printed only: how the entry count of the show list is read, and one crowded show. */
async function printShowDetails(player, bigShowId) {
  const { events } = await recorder.measure(() => ask(player, '/competition?page=1&limit=20&showType=ridden'));
  const count = events.find(({ query }) => query.includes('"show_entries"'));
  if (!count) {
    print('show list: no statement reads show_entries');
  } else {
    const plan = await prisma.$queryRawUnsafe(`EXPLAIN ${count.query}`, ...JSON.parse(count.params));
    print(`show list entry count:\n  ${count.query}`);
    print(plan.map(row => `  ${row['QUERY PLAN']}`).join('\n'));
  }
  const times = [];
  let answer;
  for (let i = 0; i <= measuredRounds; i += 1) {
    const started = performance.now();
    answer = await ask(player, `/competition/show/${bigShowId}/entries`);
    times.push(performance.now() - started);
  }
  const listed = answer.status === 200 ? bodyOf(answer).entries.length : `status ${answer.status}`;
  print(
    `one show's entry list (${listed} entries): ${Math.round(middle(times.slice(1)))} ms of server ` +
      `time, ${Math.round(answer.wire.length / 1024)} KB`,
  );
}

describe('busy screens: ready in about one second, 100 horses no slower than 5 (Equoria-y1ntp)', () => {
  let figures;

  beforeAll(async () => {
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));

    const crowd = await makeUser('crowd');
    const day = 24 * 60 * 60 * 1000;
    const pastShows = await makeShows('past', resultsPerHorse, i => ({
      status: 'completed',
      runDate: new Date(Date.now() - (i + 1) * day),
    }));
    // Enough open shows to fill a page; their entries close well after the run ends.
    const open = closes => ({ status: 'open', closeDate: closes, runDate: closes });
    const openShows = await makeShows('open', openShowCount, i => open(new Date(Date.now() + day / 24 + i * 1000)));
    const [bigShow] = await makeShows('big', 1, () => open(new Date(Date.now() + day)));

    const players = [];
    for (const size of sizes) {
      players.push(await makePlayer(size, { senderId: crowd.id, pastShows, enteredShowId: openShows[0].id }));
    }
    const crowdHorses = await makeHorses(crowd.id, 'crowd', bigShowEntries);
    await prisma.showEntry.createMany({
      data: crowdHorses.map(horseId => ({ showId: bigShow.id, horseId, userId: crowd.id })),
    });

    figures = await measureScreens(players);

    print('\nscreen     horses  ready ms (middle of 5)  statements  KB     all five, ms');
    for (const [screen, bySize] of Object.entries(figures)) {
      for (const size of sizes) {
        const { ms, statements, bytes, all } = bySize[size];
        print(
          `${screen.padEnd(10)} ${String(size).padStart(6)}  ${String(ms).padStart(22)}  ` +
            `${String(statements.length).padStart(10)}  ${String(Math.round(bytes / 1024)).padStart(5)}  ${all.join(' ')}`,
        );
      }
    }
    await printShowDetails(players.at(-1), bigShow.id);
  }, 600_000);

  afterAll(async () => {
    agent.destroy();
    try {
      if (server) {
        await new Promise(resolve => server.close(resolve));
      }
      await cleanup.run();
    } finally {
      await observedClient.$disconnect();
    }
  }, 120_000);

  it('has every screen ready within one second at 1, 5 and 100 horses', () => {
    const slow = Object.entries(figures).flatMap(([screen, bySize]) =>
      sizes
        .filter(size => !(bySize[size].ms <= readyLimitMs))
        .map(size => `${screen}, ${size} horses: ${bySize[size].ms} ms (limit ${readyLimitMs})`),
    );
    expect(slow).toEqual([]);
  });

  it('asks the database no more for 100 horses than for 1 or 5', () => {
    const grown = Object.entries(figures).flatMap(([screen, bySize]) =>
      [1, 5]
        .filter(size => bySize[100].statements.length > bySize[size].statements.length)
        .map(size => ({
          screen,
          statements: `${bySize[100].statements.length} for 100 horses, ${bySize[size].statements.length} for ${size}`,
          extra: extraStatements(bySize[100].statements, bySize[size].statements),
        })),
    );
    expect(grown).toEqual([]);
  });

  it('is at most 250 ms slower for 100 horses than for 5', () => {
    const slower = Object.entries(figures)
      .map(([screen, bySize]) => [screen, bySize[100].ms - bySize[5].ms])
      .filter(([, more]) => !(more <= hundredOverFiveLimitMs))
      .map(([screen, more]) => `${screen}: ${more} ms more for 100 horses (limit ${hundredOverFiveLimitMs})`);
    expect(slower).toEqual([]);
  });
});
