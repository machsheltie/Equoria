/**
 * E2E fixture: a club led by a spec's player, its vote, and their removal
 * (Equoria-m00gp).
 *
 * No player-facing route creates a club (chat-1224-club-founding,
 * Equoria-nsgsk), starts a club vote (Q-DESK-1002, Equoria-82i2l) or deletes a
 * club, so the spec's club and vote are written and removed here,
 * from its own Node process, straight in the test database (the
 * prizeHistory.ts / feedHistory.ts pattern). Elections do not cascade from the
 * club, so they go first; memberships cascade with the club. Fails loudly
 * unless exactly the one club was removed.
 *
 * NOT PERMITTED here: production routes, `x-test-*` headers, or anything that
 * runs inside the backend process.
 */

import { loadE2ePrisma } from '../helpers/e2eTestStack.mjs';

type ClubTx = {
  clubElection: { deleteMany: (_a: { where: { clubId: number } }) => Promise<{ count: number }> };
  club: { deleteMany: (_a: { where: { id: number } }) => Promise<{ count: number }> };
};
type NewVote = {
  clubId: number;
  position: string;
  status: 'open';
  startsAt: Date;
  endsAt: Date;
};
type NewClub = {
  name: string;
  type: 'discipline' | 'breed';
  category: string;
  description: string;
  leaderId: string;
  members: { create: { userId: string; role: 'president' } };
};
type PrismaSubset = ClubTx & {
  club: { create: (_a: { data: NewClub }) => Promise<{ id: number }> };
  clubElection: { create: (_a: { data: NewVote }) => Promise<{ id: number }> };
  $transaction: <T>(_fn: (_tx: ClubTx) => Promise<T>) => Promise<T>;
};

async function getPrisma(): Promise<PrismaSubset> {
  const prisma = (await loadE2ePrisma()) as Partial<PrismaSubset> | undefined;
  if (!prisma?.club || !prisma?.clubElection || !prisma?.$transaction) {
    throw new Error('Could not resolve prisma from packages/database/prismaClient.mjs');
  }
  return prisma as PrismaSubset;
}

/** A Dressage club with `userId` as its president and only member. Returns its id. */
export async function createLedClub(userId: string, name: string): Promise<number> {
  const prisma = await getPrisma();
  const { id } = await prisma.club.create({
    data: {
      name,
      type: 'discipline',
      category: 'Dressage',
      description: 'A club created by the community hub stats spec.',
      leaderId: userId,
      members: { create: { userId, role: 'president' } },
    },
  });
  return id;
}

/** Open a week-long President vote that started a minute ago. */
export async function openClubVote(clubId: number): Promise<void> {
  const prisma = await getPrisma();
  const now = Date.now();
  await prisma.clubElection.create({
    data: {
      clubId,
      position: 'President',
      status: 'open',
      startsAt: new Date(now - 60_000),
      endsAt: new Date(now + 7 * 24 * 60 * 60 * 1000),
    },
  });
}

/** Delete one club and its elections (memberships cascade). */
export async function removeClub(clubId: number): Promise<void> {
  const prisma = await getPrisma();
  const removed = await prisma.$transaction(async (tx) => {
    await tx.clubElection.deleteMany({ where: { clubId } });
    const { count } = await tx.club.deleteMany({ where: { id: clubId } });
    return count;
  });
  if (removed !== 1) {
    throw new Error(`clubs fixture expected to delete club ${clubId}, deleted ${removed}`);
  }
}
