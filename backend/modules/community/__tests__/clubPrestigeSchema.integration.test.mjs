/**
 * What the database itself refuses about a quarter's Prestige Clubs and their pennants
 * (Equoria-sanaf, for Equoria-1zgbx.1 and .2; Q-DESK-777, 778, 1064, 1078, 1079).
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { accepted, at, foreignKeyRefusing, schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-sanafClubPrestige');
afterAll(() => rows.cleanUp(), 60000);

const quarter = '2027-Q2';
const quarterKey = 'club_prestige_pieces_clubPrestigeQuarterId_quarter_fkey';
const onSale = { price: 500, listedAt: at };

const makePiece = (named, maker, extra = {}) =>
  prisma.clubPrestigePiece.create({
    data: {
      clubPrestigeQuarterId: named.id,
      quarter: named.quarter,
      madeById: maker.id,
      ownerId: maker.id,
      madeAt: at,
      ...extra,
    },
  });
const change = (piece, data) => prisma.clubPrestigePiece.update({ where: { id: piece.id }, data });
const stored = ({ id }) => prisma.clubPrestigePiece.findUnique({ where: { id } });

/** A player whose own club is a Prestige Club of `quarter`. */
async function prestigeClub() {
  const player = await rows.player();
  const club = await rows.club(player.id);
  return { player, club, named: await rows.prestigeQuarter(club, quarter) };
}

describe('a Prestige Club of a quarter', () => {
  it('is named once per quarter', async () => {
    const { club } = await prestigeClub();
    expect(await prismaRejectionOf(rows.prestigeQuarter(club, quarter))).toBe('P2002 on clubId+quarter');
    expect(await prismaRejectionOf(rows.prestigeQuarter(club, '2027-Q3'))).toBe(accepted);
    expect(await prismaRejectionOf(prestigeClub())).toBe(accepted);
  });

  it.each(['2027-Q5', '2027-Q0', '2027-1', '27-Q1', '2027-Q12', ''])('refuses the quarter "%s"', async wrong => {
    const club = await rows.club((await rows.player()).id);
    expect(await prismaRejectionOf(rows.prestigeQuarter(club, wrong))).toBe(
      '23514 on club_prestige_quarters_quarter_check',
    );
  });

  it('is a real club, and the honor outlives it', async () => {
    expect(await foreignKeyRefusing(rows.prestigeQuarter({ id: -1, name: rows.name() }, quarter))).toBe(
      'club_prestige_quarters_clubId_fkey',
    );
    const { player, club, named } = await prestigeClub();
    const piece = await makePiece(named, player);
    await prisma.club.delete({ where: { id: club.id } });
    expect(await prisma.clubPrestigeQuarter.findUnique({ where: { id: named.id } })).toEqual({
      ...named,
      clubId: null,
    });
    expect(await stored(piece)).toEqual(piece);
  });

  it('gives what earned it only when named', async () => {
    const { named } = await prestigeClub();
    expect(named).not.toHaveProperty('evidence');
    const where = { id: named.id };
    expect(await prisma.clubPrestigeQuarter.findUnique({ where })).toEqual(named);
    expect(await prisma.clubPrestigeQuarter.findUnique({ where, select: { evidence: true } })).toEqual({
      evidence: { test: true },
    });
  });

  it('cannot be deleted while it has a pennant', async () => {
    const { player, named } = await prestigeClub();
    await makePiece(named, player);
    expect(await foreignKeyRefusing(prisma.clubPrestigeQuarter.delete({ where: { id: named.id } }))).toBe(quarterKey);
  });
});

describe('a pennant', () => {
  const again = 'P2002 on madeById+quarter';

  it('is made once per maker and quarter, also after a sale and through another club', async () => {
    const { player: maker, named } = await prestigeClub();
    const { player: buyer, named: otherClub } = await prestigeClub();
    const piece = await makePiece(named, maker);
    expect(await prismaRejectionOf(makePiece(named, maker))).toBe(again);
    await change(piece, { ownerId: buyer.id });
    expect(await prismaRejectionOf(makePiece(named, maker))).toBe(again);
    expect(await prismaRejectionOf(makePiece(otherClub, maker))).toBe(again);
    // The buyer still makes their own.
    expect(await prismaRejectionOf(makePiece(otherClub, buyer))).toBe(accepted);
  });

  it("is of its club's own quarter", async () => {
    const { player, named } = await prestigeClub();
    expect(await foreignKeyRefusing(makePiece(named, player, { quarter: '2027-Q3' }))).toBe(quarterKey);
  });

  it('has a real maker and a real owner', async () => {
    const { player, named } = await prestigeClub();
    const made = extra => foreignKeyRefusing(makePiece(named, player, extra));
    expect(await made({ madeById: 'noSuchPlayer' })).toBe('club_prestige_pieces_madeById_fkey');
    expect(await made({ ownerId: 'noSuchPlayer' })).toBe('club_prestige_pieces_ownerId_fkey');
  });

  it.each([
    ['a price without a listing time', { price: 500 }, 'listing'],
    ['a listing time without a price', { listedAt: at }, 'listing'],
    ['a price of 0', { price: 0, listedAt: at }, 'price'],
    ['being shown while on sale', { ...onSale, shown: true }, 'shown'],
  ])('refuses %s', async (_label, data, check) => {
    const { player, named } = await prestigeClub();
    const piece = await makePiece(named, player);
    const refusal = `23514 on club_prestige_pieces_${check}_check`;
    expect(await prismaRejectionOf(change(piece, data))).toBe(refusal);
    expect(await prismaRejectionOf(change(piece, onSale))).toBe(accepted);
  });

  it('hangs one at a time per owner', async () => {
    const { player: owner, named } = await prestigeClub();
    const { player: seller, named: sellersClub } = await prestigeClub();
    await makePiece(named, owner, { shown: true });
    const bought = await makePiece(sellersClub, seller, { shown: true });
    expect(await prismaRejectionOf(change(bought, { ownerId: owner.id }))).toBe('P2002 on ownerId');
    expect(await prismaRejectionOf(change(bought, { ownerId: owner.id, shown: false }))).toBe(accepted);
  });

  it("outlives its maker's account once sold, and goes with its owner's", async () => {
    const { player: maker, club, named } = await prestigeClub();
    const buyer = await rows.player();
    const piece = await makePiece(named, maker, { ownerId: buyer.id });
    await prisma.club.delete({ where: { id: club.id } });
    await prisma.user.delete({ where: { id: maker.id } });
    expect(await stored(piece)).toEqual({ ...piece, madeById: null });
    await prisma.user.delete({ where: { id: buyer.id } });
    expect(await stored(piece)).toBeNull();
  });
});
