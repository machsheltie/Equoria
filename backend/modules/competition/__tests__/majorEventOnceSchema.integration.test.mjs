/**
 * One Qualifier, one Championship and one Invitational per event and level (Equoria-0p4lt, for
 * Equoria-3siaj.2), held by the real database. Shows of the other classes are not covered.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { prismaRejectionOf } from '../../../__tests__/helpers/expectPrismaRejection.mjs';
import { accepted, schemaRows, tag } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-0p4ltMajor');
afterAll(() => rows.cleanUp(), 60000);

const event = (prestigeEventClass, extra = {}) => ({
  prestigeEventClass,
  prestigeOccurrenceKey: `schemaTest/${tag()}`,
  ...extra,
});
// Prisma names the index's columns, not the index; no other index holds these two.
const again = 'P2002 on levelMin+prestigeOccurrenceKey';

describe('a major event', () => {
  it.each([['qualifier'], ['championship'], ['prestigeInvitational']])(
    'refuses a second %s of one event at one level',
    async eventClass => {
      const first = event(eventClass);
      await rows.show(first);
      expect(await prismaRejectionOf(rows.show({ ...first, levelMax: 5 }))).toBe(again);
      expect(await prismaRejectionOf(rows.show({ ...first, levelMin: 2, levelMax: 2 }))).toBe(accepted);
      expect(await prismaRejectionOf(rows.show(event(eventClass)))).toBe(accepted);
    },
  );

  it('refuses it after the first was cancelled, too', async () => {
    const first = event('qualifier');
    await rows.show({ ...first, status: 'cancelled' });
    expect(await prismaRejectionOf(rows.show(first))).toBe(again);
  });

  it('any number of regular shows may have no event, and Seasonal shows may share one', async () => {
    const seasonal = event('seasonalEvent');
    for (const show of [{}, {}, seasonal, seasonal]) {
      expect(await prismaRejectionOf(rows.show(show))).toBe(accepted);
    }
  });
});
// title probe
