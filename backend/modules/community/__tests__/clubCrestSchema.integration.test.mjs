/** A club's crest (Equoria-0p4lt, for Equoria-0npnn.1), in the real database. */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-0p4ltCrest');
let leader;
beforeAll(async () => {
  leader = await rows.player();
});
afterAll(() => rows.cleanUp(), 60000);

const crestOf = id => prisma.club.findUnique({ where: { id }, select: { crest: true } });

describe("a club's crest", () => {
  it('is none for a new club, and is left out of every whole club row', async () => {
    const created = await rows.club(leader.id);
    expect(await crestOf(created.id)).toEqual({ crest: null });
    const crest = { shield: 'schemaTestShield' };
    const updated = await prisma.club.update({ where: { id: created.id }, data: { crest } });
    const read = await prisma.club.findUnique({ where: { id: created.id } });
    const { clubsLed } = await prisma.user.findUnique({ where: { id: leader.id }, include: { clubsLed: true } });
    for (const club of [created, updated, read, clubsLed[0]]) {
      expect(club.id).toBe(created.id);
      expect(Object.keys(club)).not.toContain('crest');
    }
    expect(await crestOf(created.id)).toEqual({ crest });
  });

  it('the server before this change still starts a club', async () => {
    // Exactly the columns the earlier code names.
    const [club] = await prisma.$queryRaw`
      INSERT INTO "Club" ("name", "type", "category", "description", "leaderId")
      VALUES (${rows.name()}, 'discipline', 'Dressage', 'schema test club', ${leader.id}) RETURNING "id", "crest"`;
    rows.ids.clubs.push(club.id);
    expect(club.crest).toBeNull();
  });
});
