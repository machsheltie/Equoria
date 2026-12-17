/**
 * Trait reveal news (owner ruling Q-DESK-863 A, 2026-12-17; Equoria-m4rej).
 *
 * Drives the real nightly reveal against the real database and reads the result
 * through the real "while you were gone" endpoint: one message and one
 * "while you were gone" line per trait that comes to light, one line when the
 * 21 days end, and no line that ever names a hidden trait.
 */

import { describe, beforeAll, afterAll, it, expect } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { traitRevealSettings } from '../config/traitRevealSettings.mjs';
import { runNightlyTraitReveal } from '../services/traitRevealEngine.mjs';
import { playerTraitLabel } from '../rules/epigeneticTraits.mjs';

const RUN = randomBytes(5).toString('hex');
const HOUR = 3_600_000;
const always = () => 0;
const NOW = new Date(startOfGameDayIndex(gameDayIndex(new Date())).getTime() + 12 * HOUR);
const TODAY = gameDayIndex(NOW);
const days = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const longAgo = new Date(Date.now() - 48 * HOUR).toISOString();

const cleanup = createCleanupTracker();
const horseIds = [];
let user;
let other;
let groom;
let token;

beforeAll(async () => {
  const make = tag =>
    prisma.user.create({
      data: {
        emailVerified: true,
        username: `tf-news-${tag}-${RUN}`,
        email: `tf-news-${tag}-${RUN}@example.com`,
        password: 'x',
        firstName: 'Test',
        lastName: 'Fixture',
      },
    });
  user = await make('a');
  other = await make('b');
  groom = await prisma.groom.create({
    data: { name: `tf-news-groom-${RUN}`, personality: 'gentle', userId: user.id },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  cleanup.add(
    () => prisma.notification.deleteMany({ where: { userId: { in: [user.id, other.id] } } }),
    'notifications',
  );
  cleanup.add(() => prisma.traitHistoryLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'traitHistoryLog');
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { groomId: groom.id } }), 'groomInteractions');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: groom.id } }), 'groom');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: [user.id, other.id] } } }), 'users');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

async function makeHorse({ livedDays, hidden, groomedOn, owner = user }) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-news-${RUN}-${horseIds.length}`,
      sex: 'Filly',
      dateOfBirth: gameCalendarDate(NOW, -livedDays),
      userId: owner.id,
      epigeneticModifiers: { positive: [], negative: [], hidden },
    },
    horseIds,
  );
  for (const dayOfLife of groomedOn) {
    await prisma.groomInteraction.create({
      data: {
        interactionType: 'groomHorse',
        duration: 0,
        foalId: horse.id,
        groomId: groom.id,
        timestamp: new Date(startOfGameDayIndex(TODAY - livedDays + dayOfLife - 1).getTime() + 10 * HOUR),
      },
    });
  }
  return horse;
}

const reveal = horse =>
  runNightlyTraitReveal({ settings: traitRevealSettings, rng: always, now: NOW, horseIds: [horse.id] });
const newsOf = userId =>
  prisma.notification.findMany({
    where: { userId, type: { in: ['traitRevealed', 'traitWindowEnded'] } },
    orderBy: { id: 'asc' },
  });
const wyagItems = async () => {
  const res = await request(app)
    .get(`/api/v1/while-you-were-gone?since=${encodeURIComponent(longAgo)}`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  return res.body.data.items.filter(i => i.type === 'foal-milestone');
};

describe('trait reveal news (Q-DESK-863 A)', () => {
  it('a trait that comes to light makes one message and one while-you-were-gone line, never naming a hidden trait', async () => {
    // Day 3 opens the common gate: brave is revealed; fearful (negative) stays hidden.
    const horse = await makeHorse({ livedDays: 4, hidden: ['brave', 'fearful'], groomedOn: [1, 2, 3, 4] });
    const result = await reveal(horse);
    expect(result).toMatchObject({ errors: 0, changes: 1 });

    const news = await newsOf(user.id);
    expect(news).toHaveLength(1);
    expect(news[0].type).toBe('traitRevealed');
    expect(news[0].payload).toEqual({
      horseId: horse.id,
      horseName: horse.name,
      traitLabel: playerTraitLabel('brave'),
    });

    const lines = (await wyagItems()).filter(i => i.title.includes(horse.name));
    expect(lines.map(i => i.title)).toEqual([`${horse.name}'s ${playerTraitLabel('brave')} has come to light`]);

    const everything = JSON.stringify([news, lines]);
    expect(everything).not.toContain(playerTraitLabel('fearful'));
    expect(everything).not.toContain('fearful');
  }, 60_000);

  it('the end of the 21 days makes one more line that names no trait, and a repeat run adds nothing', async () => {
    const horse = await makeHorse({
      livedDays: 22,
      hidden: ['brave', 'fearful'],
      groomedOn: days(1, 22),
    });
    await reveal(horse);
    const rows = (await newsOf(user.id)).filter(n => n.payload.horseId === horse.id);
    expect(rows.map(n => n.type)).toEqual(['traitRevealed', 'traitWindowEnded']);
    const ended = rows[1];
    expect(ended.payload).toEqual({ horseId: horse.id, horseName: horse.name });

    const lines = (await wyagItems()).filter(i => i.title.includes(horse.name)).map(i => i.title);
    expect(lines).toContain(`${horse.name}'s first 21 days are over`);
    expect(lines).toContain(`${horse.name}'s ${playerTraitLabel('brave')} has come to light`);
    expect(JSON.stringify([rows, lines])).not.toContain(playerTraitLabel('fearful'));

    await reveal(horse);
    expect((await newsOf(user.id)).filter(n => n.payload.horseId === horse.id)).toHaveLength(2);
  }, 60_000);

  it('a day that uncovers nothing writes nothing, and the news goes only to the horse owner', async () => {
    const quiet = await makeHorse({ livedDays: 2, hidden: ['brave'], groomedOn: [1, 2] });
    const theirs = await makeHorse({ livedDays: 4, hidden: ['brave'], groomedOn: [1, 2, 3, 4], owner: other });
    const before = (await newsOf(user.id)).length;
    await reveal(quiet);
    expect((await newsOf(user.id)).length).toBe(before);
    await reveal(theirs);
    expect((await newsOf(user.id)).length).toBe(before);
    expect(await newsOf(other.id)).toHaveLength(1);
  }, 60_000);
});
