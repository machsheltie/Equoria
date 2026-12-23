/**
 * The horse a Sales Board thread is about (Equoria-0p4lt, for Equoria-m2jpv.1), in the real
 * database.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { foreignKeyRefusing, schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-0p4ltThread');
let author;
beforeAll(async () => {
  author = await rows.player();
});
afterAll(() => rows.cleanUp(), 60000);

const addThread = (extra = {}) =>
  prisma.forumThread.create({ data: { section: 'sales', title: rows.name(), authorId: author.id, ...extra } });
const horseOf = id => prisma.forumThread.findUnique({ where: { id }, select: { horseId: true } });

describe("a thread's horse", () => {
  it('is none unless given, and never one that does not exist', async () => {
    expect(await horseOf((await addThread()).id)).toEqual({ horseId: null });
    expect(await foreignKeyRefusing(addThread({ horseId: 2147483647 }))).toBe('ForumThread_horseId_fkey');
  });

  it('is emptied, and the thread kept, when the horse is deleted', async () => {
    const horse = await rows.horse();
    const { id } = await addThread({ horseId: horse.id });
    expect(await horseOf(id)).toEqual({ horseId: horse.id });
    await prisma.horse.delete({ where: { id: horse.id } });
    expect(await horseOf(id)).toEqual({ horseId: null });
  });

  it('is left out of every whole thread row', async () => {
    const horse = await rows.horse();
    const created = await addThread({ horseId: horse.id });
    const read = await prisma.forumThread.findUnique({ where: { id: created.id } });
    const { salesThreads } = await prisma.horse.findUnique({
      where: { id: horse.id },
      include: { salesThreads: true },
    });
    for (const thread of [created, read, salesThreads[0]]) {
      expect(thread.id).toBe(created.id);
      expect(Object.keys(thread)).not.toContain('horseId');
    }
  });

  it('the server before this change still starts a thread', async () => {
    // Exactly the columns the earlier code names.
    const [thread] = await prisma.$queryRaw`
      INSERT INTO "ForumThread" ("section", "title", "authorId", "tags")
      VALUES ('sales', ${rows.name()}, ${author.id}, '{}') RETURNING "horseId"`;
    expect(thread).toEqual({ horseId: null });
  });
});
