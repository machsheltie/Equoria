/**
 * Rows for tests of what the database itself refuses (Equoria-0p4lt). Real rows in the test
 * database; each maker remembers its row and `cleanUp` deletes exactly those.
 */

import { randomBytes } from 'node:crypto';
import prisma from '../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../tests/helpers/fixtureColor.mjs';
import { testHorseData } from './createTestHorse.mjs';
import { createCleanupTracker } from './failLoudCleanup.mjs';

/** What `prismaRejectionOf` answers when the database took the write. */
export const accepted = 'resolved without rejecting';
export const tag = () => randomBytes(4).toString('hex');
export const at = new Date('2026-12-20T12:00:00Z');

/**
 * The foreign key that refused a write, or `accepted`. Prisma names the key of a refused insert, but
 * hands on Postgres's own words when Postgres 18 refuses a delete (15 gives both the same way).
 */
export async function foreignKeyRefusing(promise) {
  try {
    await promise;
  } catch (reason) {
    const named =
      reason.meta?.constraint ?? /foreign key constraint \\?"([^"\\]+)/.exec(reason.message)?.[1];
    return named ?? String(reason);
  }
  return accepted;
}

/**
 * What a test's show of `eventClass` needs beside its class and key: a breed for a Registry
 * Championship (Q-DESK-1082), nothing for any other. The breed is the seeded one with the lowest id.
 */
export async function registryBreedFor(eventClass) {
  if (eventClass !== 'registryChampionship') {
    return {};
  }
  const { id } = await prisma.breed.findFirstOrThrow({
    orderBy: { id: 'asc' },
    select: { id: true },
  });
  return { registryBreedId: id };
}

/** Row makers whose names all start with `prefix`. */
export function schemaRows(prefix) {
  const ids = { users: [], horses: [], shows: [], clubs: [], themes: [], breeds: [], quarters: [] };
  const name = () => `${prefix}-${tag()}`;
  const keep = (list, row) => {
    ids[list].push(row.id);
    return row;
  };

  let themeYear = 4000 + (randomBytes(2).readUInt16BE() % 5000);
  const showData = extra => ({
    name: name(),
    discipline: 'Dressage',
    entryFee: 0,
    levelMin: 1,
    levelMax: 1,
    prize: 0,
    runDate: at,
    status: 'completed',
    ...extra,
  });

  return {
    ids,
    name,
    player: async () => {
      const username = name();
      return keep(
        'users',
        await prisma.user.create({
          data: {
            username,
            email: `${username}@test.local`,
            password: 'irrelevantHash',
            firstName: 'Schema',
            lastName: 'Tester',
            emailVerified: true,
          },
        }),
      );
    },
    horse: async extra => {
      const data = await testHorseData(prisma, {
        ...fixtureColor(),
        name: name(),
        sex: 'Mare',
        dateOfBirth: new Date('2020-01-01T00:00:00Z'),
        age: 6,
        ...extra,
      });
      return keep('horses', await prisma.horse.create({ data }));
    },
    show: async extra =>
      keep('shows', await prisma.show.create({ data: showData(extra), select: { id: true } })),
    club: async leaderId =>
      keep(
        'clubs',
        await prisma.club.create({
          data: {
            name: name(),
            type: 'discipline',
            category: 'Dressage',
            description: 'schema test club',
            leaderId,
          },
        }),
      ),
    /** A breed of the test's own, so a delete that is wrongly allowed harms no real breed. */
    breed: async () => keep('breeds', await prisma.breed.create({ data: { name: name() } })),
    /** `club` as a Prestige Club of `quarter`; its pennants go with it at clean-up. */
    prestigeQuarter: async (club, quarter, extra) =>
      keep(
        'quarters',
        await prisma.clubPrestigeQuarter.create({
          data: {
            clubId: club?.id ?? null,
            clubName: club?.name ?? name(),
            quarter,
            evidence: { test: true },
            rulesVersion: 'test',
            closesAt: at,
            namedAt: at,
            ...extra,
          },
        }),
      ),
    /** A draft theme of a month far past every other suite's. */
    theme: async extra =>
      keep(
        'themes',
        await prisma.seasonalTheme.create({
          data: {
            monthKey: `${themeYear++}-06`,
            name: name(),
            ...extra,
          },
        }),
      ),
    async cleanUp() {
      const cleanup = createCleanupTracker();
      const remove = (list, label, how) => {
        if (ids[list].length > 0) {
          cleanup.add(() => how({ in: ids[list] }), label);
        }
      };
      remove('themes', 'themeShows', themeId =>
        prisma.seasonalThemeShow.deleteMany({ where: { themeId } }),
      );
      remove('themes', 'crafts', themeId =>
        prisma.seasonalCraft.deleteMany({ where: { themeId } }),
      );
      remove('themes', 'themes', id => prisma.seasonalTheme.deleteMany({ where: { id } }));
      remove('quarters', 'pennants', clubPrestigeQuarterId =>
        prisma.clubPrestigePiece.deleteMany({ where: { clubPrestigeQuarterId } }),
      );
      remove('quarters', 'prestigeQuarters', id =>
        prisma.clubPrestigeQuarter.deleteMany({ where: { id } }),
      );
      remove('users', 'threads', authorId =>
        prisma.forumThread.deleteMany({ where: { authorId } }),
      );
      remove('clubs', 'elections', clubId => prisma.clubElection.deleteMany({ where: { clubId } }));
      remove('clubs', 'clubs', id => prisma.club.deleteMany({ where: { id } }));
      remove('shows', 'shows', id => prisma.show.deleteMany({ where: { id } }));
      remove('horses', 'horses', id => prisma.horse.deleteMany({ where: { id } }));
      remove('users', 'users', id => prisma.user.deleteMany({ where: { id } }));
      remove('breeds', 'breeds', id => prisma.breed.deleteMany({ where: { id } }));
      await cleanup.run();
    },
  };
}
