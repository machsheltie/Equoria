/**
 * What the database itself refuses about the breed of a Registry Championship (Equoria-sanaf, for
 * Equoria-2xni0.3; Q-DESK-1082): always one breed, no other show has one, and one show per event.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { accepted, at, foreignKeyRefusing, schemaRows, tag } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-sanafRegistry');
afterAll(() => rows.cleanUp(), 60000);

const registry = (breed, extra = {}) => ({
  prestigeEventClass: 'registryChampionship',
  prestigeOccurrenceKey: `schemaTest/${tag()}`,
  registryBreedId: breed.id,
  ...extra,
});
const breedCheck = '23514 on shows_registryBreedId_check';
const breedKey = 'shows_registryBreedId_fkey';
const otherClasses = [
  'regular',
  'seasonalEvent',
  'qualifier',
  'championship',
  'prestigeInvitational',
  'seasonalChampionship',
];

describe('the breed of a Registry Championship', () => {
  it('is always there', async () => {
    const breed = await rows.breed();
    expect(await prismaRejectionOf(rows.show(registry(breed, { registryBreedId: null })))).toBe(breedCheck);
    expect(await prismaRejectionOf(rows.show(registry(breed)))).toBe(accepted);
  });

  it('is on no show of the other six classes', async () => {
    const breed = await rows.breed();
    for (const prestigeEventClass of otherClasses) {
      const event = registry(breed, { prestigeEventClass });
      expect(await prismaRejectionOf(rows.show(event))).toBe(breedCheck);
      expect(await prismaRejectionOf(rows.show({ ...event, registryBreedId: null }))).toBe(accepted);
    }
  });

  it('is a real breed, which cannot be deleted from then on', async () => {
    expect(await foreignKeyRefusing(rows.show(registry({ id: -1 })))).toBe(breedKey);
    const breed = await rows.breed();
    await rows.show(registry(breed));
    expect(await foreignKeyRefusing(prisma.breed.delete({ where: { id: breed.id } }))).toBe(breedKey);
  });
});

describe('one Registry Championship per event', () => {
  // Prisma names the index's columns, not the index. The shows have different names and levels, so
  // no other unique index can refuse the second.
  const again = 'P2002 on prestigeOccurrenceKey';

  it.each(['completed', 'cancelled'])('refuses a second after a %s one', async status => {
    const breed = await rows.breed();
    const first = registry(breed, { status });
    await rows.show(first);
    expect(await prismaRejectionOf(rows.show({ ...first, status: 'open', levelMin: 2, levelMax: 2 }))).toBe(again);
  });

  it("accepts another breed's, with a key of its own", async () => {
    await rows.show(registry(await rows.breed()));
    expect(await prismaRejectionOf(rows.show(registry(await rows.breed())))).toBe(accepted);
  });
});

describe('what the server sends and writes today', () => {
  it('leaves the breed out of every whole show, and gives it when named', async () => {
    const breed = await rows.breed();
    const { id } = await rows.show(registry(breed));
    expect(await prisma.show.findUnique({ where: { id } })).not.toHaveProperty('registryBreedId');
    expect(await prisma.show.findUnique({ where: { id }, select: { registryBreedId: true } })).toEqual({
      registryBreedId: breed.id,
    });
  });

  it('still takes a show from the server before this, which names only its own columns', async () => {
    const [show] = await prisma.$queryRaw`
      INSERT INTO "shows" ("name", "discipline", "levelMin", "levelMax", "entryFee", "prize", "runDate", "updatedAt")
      VALUES (${rows.name()}, 'Dressage', 1, 1, 0, 0, ${at.toISOString()}::timestamp, NOW())
      RETURNING "id", "registryBreedId", "teamRun"`;
    rows.ids.shows.push(show.id);
    expect(show).toEqual({ id: show.id, registryBreedId: null, teamRun: null });
  });
});
// title probe
