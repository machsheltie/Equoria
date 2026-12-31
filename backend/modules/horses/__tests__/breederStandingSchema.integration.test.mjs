/**
 * What the database itself refuses about a player's standing as a breeder of one breed
 * (Equoria-sanaf, for Equoria-2xni0.3; Q-DESK-765, 1022).
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { accepted, at, foreignKeyRefusing, schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-sanafStanding');
afterAll(() => rows.cleanUp(), 60000); // a standing goes with its player

const evidence = { horses: [1, 2, 3] };
const reach = (player, breed, standing = 'established') =>
  prisma.breederStanding.create({
    data: { userId: player.id, breedId: breed.id, standing, evidence, rulesVersion: 'test', reachedAt: at },
  });

describe('a breeder standing', () => {
  it('is reached once per player, breed and step', async () => {
    const [player, other] = [await rows.player(), await rows.player()];
    const [breed, second] = [await rows.breed(), await rows.breed()];
    for (const standing of ['established', 'respected', 'celebrated']) {
      expect(await prismaRejectionOf(reach(player, breed, standing))).toBe(accepted);
    }
    expect(await prismaRejectionOf(reach(player, breed))).toBe('P2002 on breedId+standing+userId');
    expect(await prismaRejectionOf(reach(player, second))).toBe(accepted);
    expect(await prismaRejectionOf(reach(other, breed))).toBe(accepted);
  });

  it('is one of the three steps', async () => {
    const [player, breed] = [await rows.player(), await rows.breed()];
    expect(await prismaRejectionOf(reach(player, breed, 'legendary'))).toBe(
      '23514 on breeder_standings_standing_check',
    );
  });

  it('is of a real player and a real breed', async () => {
    const [player, breed] = [await rows.player(), await rows.breed()];
    expect(await foreignKeyRefusing(reach({ id: 'noSuchPlayer' }, breed))).toBe('breeder_standings_userId_fkey');
    expect(await foreignKeyRefusing(reach(player, { id: -1 }))).toBe('breeder_standings_breedId_fkey');
  });

  it('keeps its breed from being deleted, and goes with its player', async () => {
    const [player, breed] = [await rows.player(), await rows.breed()];
    await reach(player, breed);
    const removeBreed = () => prisma.breed.delete({ where: { id: breed.id } });
    expect(await foreignKeyRefusing(removeBreed())).toBe('breeder_standings_breedId_fkey');
    await prisma.user.delete({ where: { id: player.id } });
    expect(await prisma.breederStanding.count({ where: { userId: player.id } })).toBe(0);
    expect(await foreignKeyRefusing(removeBreed())).toBe(accepted);
  });

  it('gives what earned it only when named', async () => {
    const made = await reach(await rows.player(), await rows.breed());
    expect(made).not.toHaveProperty('evidence');
    const where = { id: made.id };
    expect(await prisma.breederStanding.findUnique({ where })).toEqual(made);
    expect(await prisma.breederStanding.findUnique({ where, select: { evidence: true } })).toEqual({ evidence });
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
