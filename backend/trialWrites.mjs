// THROWAWAY (Equoria-yaagy.7): the fold of way B (how long it holds results off) and the
// settlements of a Conformation Show and a ridden show, today and with way A's writes. Never lands.
import { say, run, prisma, scale } from './trialSeed.mjs';
import { totalTables } from './trialSql.mjs';

export default async function trialWrites(trial) {
  const { setAfter, maxId, replica, tidy, empty, useIndex, median } = trial;
  const { addToTotals, addAtSettlement, playersMade, problems } = trial;
  const round = ms => Math.round(ms);
  const report = (label, values) =>
    say(
      `WRITE | ${label} | median ${round(median(values))} | worst ${round(Math.max(...values))} | ` +
        `all ${values.map(round).join(' ')}`,
    );

  // --- the fold ---------------------------------------------------------------------------------

  const long = { timeout: 900_000, maxWait: 900_000 };
  const lockResults = async tx => {
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '500ms'");
    await tx.$executeRawUnsafe('LOCK TABLE "competition_results" IN SHARE ROW EXCLUSIVE MODE');
  };
  const markAndTop = async tx => {
    const [{ mark }] = await tx.$queryRaw`
      SELECT "lastResultId" AS "mark" FROM "careerTotalsMark" WHERE "id" = 1 FOR UPDATE`;
    const [{ top }] = await tx.$queryRaw`
      SELECT COALESCE(MAX("id"), 0)::int AS "top" FROM "competition_results"`;
    return { mark, top };
  };
  let folded;
  /** As the card has it: lock, highest id, add, move the mark, in one transaction. */
  const cardFold = async () => {
    let start;
    await prisma.$transaction(async tx => {
      await lockResults(tx);
      start = performance.now();
      const { mark, top } = await markAndTop(tx);
      folded = top - mark;
      await addToTotals(tx, mark, top);
    }, long);
    const held = performance.now() - start;
    return { held, total: held };
  };
  /**
   * Also tried: the lock only to read the highest id. A settlement holds its lock on the results
   * until it commits, so once the lock is had, every id up to that one is there to be read.
   */
  const briefFold = async () => {
    let start;
    let top;
    await prisma.$transaction(async tx => {
      await lockResults(tx);
      start = performance.now();
      ({ top } = await markAndTop(tx));
    }, long);
    const held = performance.now() - start;
    await prisma.$transaction(async tx => {
      const { mark } = await markAndTop(tx);
      folded = top - mark;
      await addToTotals(tx, mark, top);
    }, long);
    return { held, total: performance.now() - start };
  };

  const folds = async (label, prepare) => {
    for (const [name, fold] of [
      ['card', cardFold],
      ['brief lock', briefFold],
    ]) {
      const held = [];
      const total = [];
      for (let i = 0; i < 6; i++) {
        await prepare();
        await tidy();
        const took = await fold();
        if (i > 0) {
          held.push(took.held);
          total.push(took.total);
        }
      }
      report(`${label}, ${name} fold: results held off`, held);
      report(`${label}, ${name} fold: whole fold`, total);
      say(`WRITE | ${label}, ${name} fold: ids in the last fold ${folded}`);
    }
  };

  await useIndex(true);
  await folds('first fold (every result)', () =>
    replica(async tx => {
      await empty(tx);
      await tx.$executeRawUnsafe('UPDATE "careerTotalsMark" SET "lastResultId" = 0');
    }),
  );
  for (const n of [10_000, 90_000].map(count => Math.round(count * scale))) {
    await setAfter(n);
    const mark = (await maxId()) - n;
    for (const table of totalTables) {
      await run(`CREATE TABLE "${table}Kept" AS SELECT * FROM "${table}"`);
    }
    await folds(`fold of ${n}`, () =>
      replica(async tx => {
        await empty(tx);
        for (const table of totalTables) {
          await tx.$executeRawUnsafe(`INSERT INTO "${table}" SELECT * FROM "${table}Kept"`);
        }
        await tx.$executeRawUnsafe(`UPDATE "careerTotalsMark" SET "lastResultId" = ${mark}`);
      }),
    );
    for (const table of totalTables) {
      await run(`DROP TABLE "${table}Kept"`);
    }
  }
  // A fold that meets a settlement which has written a result and not yet committed gives way.
  const [one] = await prisma.$queryRaw`SELECT "id" FROM "competition_results" LIMIT 1`;
  let release;
  const held = new Promise(resolve => (release = resolve));
  let writing;
  const written = new Promise(resolve => (writing = resolve));
  const other = prisma.$transaction(async tx => {
    await tx.$executeRaw`UPDATE "competition_results" SET "viewedAt" = now() WHERE "id" = ${one.id}`;
    writing();
    await held;
  }, long);
  await written;
  const started = performance.now();
  const refused = await cardFold().then(
    () => 'folded',
    error => (/lock timeout|55P03/i.test(error.message) ? 'gave way' : error.message.slice(-200)),
  );
  say(
    `WRITE | fold beside an open writer: ${refused} after ${round(performance.now() - started)} ms`,
  );
  release();
  await other;

  // --- the settlements ---------------------------------------------------------------------------

  const { createTestHorse } = await import('./__tests__/helpers/createTestHorse.mjs');
  const { careForHealth } = await import('./__tests__/helpers/healthFixture.mjs');
  const { competitionDateOfBirth, giveEligibleRider } =
    await import('./__tests__/helpers/eligibleCompetitor.mjs');
  const { createEscrowedShowRow } =
    await import('./modules/competition/__tests__/helpers/escrowedShowRow.mjs');
  const { enterShowDeferredTx } =
    await import('./modules/competition/services/competitionRouteQueries.mjs');
  const { checkConformationEntryInTx } =
    await import('./modules/competition/services/conformationShowService.mjs');
  const { runConformationShowTx } =
    await import('./modules/competition/services/conformationShowRun.mjs');
  const { executeClosedShows } =
    await import('./modules/competition/shows/showExecutionService.mjs');

  const dayMs = 24 * 60 * 60 * 1000;
  const conformationSize = Math.max(100, Math.round(1_000 * scale));
  const riddenSize = 50;
  const playerAt = i => `m${1 + ((200 + i) % playersMade)}`;
  const regions = score =>
    Object.fromEntries(
      ['head', 'neck', 'shoulders', 'back', 'hindquarters', 'legs', 'hooves', 'topline'].map(r => [
        r,
        score,
      ]),
    );

  let began = performance.now();
  const presented = [];
  for (let i = 0; i < conformationSize; i++) {
    const userId = playerAt(i);
    const horse = await createTestHorse(prisma, {
      name: `trial-conformation-${i}`,
      sex: 'Mare',
      userId,
      conformationScores: regions(40 + ((i * 37) % 56)),
      gaitScores: { walk: 70, trot: 68, canter: 74, gallop: 66, gaiting: null },
      temperament: 'Calm',
      bondScore: 50,
      horseXp: 0,
      titlePoints: 0,
      breedingValueBoost: 0,
      ...careForHealth('Good'),
    });
    const groom = await prisma.groom.create({
      data: { name: `trial-groom-${i}`, personality: 'gentle', userId },
    });
    await prisma.groomAssignment.create({
      data: {
        groomId: groom.id,
        foalId: horse.id,
        userId,
        isActive: true,
        startDate: new Date(Date.now() - 5 * dayMs),
      },
    });
    presented.push({ userId, horseId: horse.id, groomId: groom.id });
  }
  const conformationShow = async label => {
    const openDate = new Date(Date.now() - 60 * 60 * 1000);
    const closeDate = new Date(openDate.getTime() + 7 * dayMs);
    const show = await prisma.show.create({
      data: {
        name: `trial ${label}`,
        discipline: 'Conformation',
        showType: 'conformation',
        status: 'open',
        entryFee: 100,
        prize: 0,
        levelMin: 1,
        levelMax: 999,
        openDate,
        closeDate,
        runDate: closeDate,
      },
    });
    for (const { userId, horseId, groomId } of presented) {
      await enterShowDeferredTx({
        show,
        showId: show.id,
        horseId,
        userId,
        prepareEntry: tx => checkConformationEntryInTx(tx, { horseId, groomId, userId }),
      });
    }
    const yesterday = new Date(Date.now() - dayMs);
    return prisma.show.update({
      where: { id: show.id },
      data: {
        openDate: new Date(Date.now() - 8 * dayMs),
        closeDate: yesterday,
        runDate: yesterday,
      },
    });
  };
  const measured = await conformationShow('conformation measured');
  const kept = await conformationShow('conformation kept');
  say(
    `settlement: Conformation of ${conformationSize} entered in ${round((performance.now() - began) / 1000)} s`,
  );

  began = performance.now();
  const riddenShows = [];
  for (let s = 0; s < 20; s++) {
    const show = await createEscrowedShowRow(prisma, {
      name: `trial ridden ${s}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 999,
      entryFee: 100,
      prize: 1000,
      status: 'open',
      openDate: new Date(Date.now() - 60 * 60 * 1000),
      closeDate: new Date(Date.now() + dayMs),
      runDate: new Date(Date.now() + dayMs),
      createdByUserId: 'm2',
    });
    for (let i = 0; i < riddenSize; i++) {
      const userId = playerAt(s * riddenSize + i);
      const horse = await createTestHorse(prisma, {
        name: `trial-ridden-${s}-${i}`,
        sex: 'Mare',
        dateOfBirth: competitionDateOfBirth(),
        age: 7,
        userId,
        healthStatus: 'Excellent',
        lastFedDate: new Date(),
        speed: 40 + ((i * 13) % 50),
        stamina: 60,
        agility: 60,
        balance: 60,
        precision: 60,
        strength: 60,
      });
      await giveEligibleRider(prisma, { horseId: horse.id, userId }, []);
      await enterShowDeferredTx({ show, showId: show.id, horseId: horse.id, userId });
    }
    riddenShows.push(
      await prisma.show.update({
        where: { id: show.id },
        data: { closeDate: new Date(Date.now() - 60 * 60 * 1000) },
      }),
    );
  }
  say(
    `settlement: ${riddenShows.length} ridden shows of ${riddenSize} entered in ${round((performance.now() - began) / 1000)} s`,
  );
  await run('VACUUM ANALYZE');

  const writes = {
    today: null,
    'today with the index on horses': null,
    'A, a statement a row': (db, results, players) => addAtSettlement(db, results, players, true),
    'A, a statement a table': (db, results, players) =>
      addAtSettlement(db, results, players, false),
  };
  const seeded = () => {
    let x = 12345;
    return () => {
      x = (x * 48271) % 2147483647;
      return x / 2147483647;
    };
  };
  const settleConformation = async (show, keep) => {
    const undo = new Error('undo');
    let ms;
    let placed;
    try {
      await prisma.$transaction(async tx => {
        const start = performance.now();
        const outcome = await runConformationShowTx(tx, show, { now: new Date(), rng: seeded() });
        ms = performance.now() - start;
        placed = outcome.results.length;
        if (!keep) {
          throw undo;
        }
      }, long);
    } catch (error) {
      if (error !== undo) {
        throw error;
      }
    }
    if (placed !== conformationSize) {
      throw new Error(`Conformation settlement placed ${placed} of ${conformationSize}`);
    }
    return ms;
  };
  // The same show each time, undone after each run: the same rows and the same work.
  await setAfter(0);
  const conformationTimes = Object.fromEntries(Object.keys(writes).map(way => [way, []]));
  for (let i = 0; i < 6; i++) {
    for (const [way, write] of Object.entries(writes)) {
      await useIndex(way !== 'today');
      globalThis.trialAtSettlement = write;
      const ms = await settleConformation(measured, false);
      if (i > 0) {
        conformationTimes[way].push(ms);
      }
    }
  }
  for (const [way, values] of Object.entries(conformationTimes)) {
    report(`settle Conformation of ${conformationSize}, ${way}`, values);
  }

  const settleRidden = async show => {
    const start = performance.now();
    await executeClosedShows({ body: { showIds: [show.id] } }, null);
    const ms = performance.now() - start;
    const results = await prisma.competitionResult.count({ where: { showId: show.id } });
    if (results !== riddenSize) {
      throw new Error(`Show ${show.id} settled ${results} of ${riddenSize}`);
    }
    return ms;
  };
  // A show a run, today and with way A by turns.
  const riddenTimes = {
    today: [],
    'today with the index on horses': [],
    'A, a statement a row': [],
  };
  for (let i = 0; i < 6; i++) {
    for (const [j, way] of Object.keys(riddenTimes).entries()) {
      await useIndex(way !== 'today');
      globalThis.trialAtSettlement = writes[way];
      const ms = await settleRidden(riddenShows[i * 3 + j]);
      if (i > 0) {
        riddenTimes[way].push(ms);
      }
    }
  }
  for (const [way, values] of Object.entries(riddenTimes)) {
    report(`settle ridden show of ${riddenSize}, ${way}`, values);
  }

  // Answers after real settlements. B: the mark stands before them. A: they wrote their rows.
  for (const [way, write, conformation, ridden] of [
    ['B', null, kept, riddenShows[18]],
    ['A', writes['A, a statement a table'], measured, riddenShows[19]],
  ]) {
    globalThis.trialAtSettlement = null;
    await setAfter(0);
    globalThis.trialAtSettlement = write;
    await settleConformation(conformation, true);
    await settleRidden(ridden);
    globalThis.trialAtSettlement = null;
    await trial.playerAnswers('today');
    await trial.playerAnswers(way);
    await trial.horseAnswers('today');
    await trial.horseAnswers(way);
    if (way === 'A') {
      // The rows the settlements kept against a count of every result.
      const count = await maxId();
      for (const table of totalTables) {
        await run(`CREATE TABLE "${table}Written" AS SELECT * FROM "${table}"`);
      }
      await replica(async tx => {
        await empty(tx);
        await tx.$executeRawUnsafe('UPDATE "careerTotalsMark" SET "lastResultId" = 0');
        await addToTotals(tx, 0, count);
      });
      for (const table of totalTables) {
        const [{ differ }] = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS "differ" FROM (
          (SELECT * FROM "${table}" EXCEPT SELECT * FROM "${table}Written") UNION ALL
          (SELECT * FROM "${table}Written" EXCEPT SELECT * FROM "${table}")) d`);
        say(
          `SAME | rows way A wrote against a recount, ${table} | A | ${differ === 0} | ${differ} differ`,
        );
        if (differ > 0) {
          problems.push(`rows way A wrote, ${table}: differ`);
        }
        await run(`DROP TABLE "${table}Written"`);
      }
    }
  }
}
