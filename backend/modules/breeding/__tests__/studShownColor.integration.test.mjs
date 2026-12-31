/**
 * A stallion is booked, or asked for, in the color the mare's owner saw (Equoria-wela9).
 *
 * Q-DESK-1281 A: when his owner has bought him another shade since the page was opened, the
 * booking stops, costs nothing and asks the player to take another look. A page that sends no
 * color is refused only for a stallion who ever got a bought shade.
 *
 * Real app, real database, no mocks. In the races a second client holds a real row lock until
 * every request is seen waiting for it, so the order is made, not hoped for.
 */

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, horseRowLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { premiumShopOpenSetting } from '../../economy/index.mjs';
import {
  ask,
  buy,
  colorChangedAnswer,
  inThisOrder,
  privateRequest,
  publicBooking,
  shadeStud,
  whileItWaits,
} from '../../../__tests__/helpers/shadeStudFixtures.mjs';
import { listAtStud } from './helpers/studBookingFixtures.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';

// The shop ships closed (Equoria-li9s4.13); a shade can only be bought once it is open.
app.set(premiumShopOpenSetting, true);

const stud = shadeStud('TestFixture-wela9look');
const barrierClient = createBarrierClient();

beforeAll(() => barrierClient.$connect());
afterAll(async () => {
  await barrierClient.$disconnect();
  await stud.cleanUp();
}, 60000);

describe.each([
  ['a public booking', publicBooking],
  ['a private request', privateRequest],
])('%s', (_name, mode) => {
  /**
   * A stallion at stud and another player's mare. She is made first, so her id is the lower one:
   * a request held up at her row has read the stallion and does not hold him yet.
   */
  async function pair({ fee = 0, colorName } = {}) {
    const studOwner = await stud.player(20);
    const mareOwner = await stud.player(0, 5000);
    const mare = await stud.mare(mareOwner);
    const stallion = await stud.stallion(studOwner, mode, { fee, colorName });
    expect(mare.id).toBeLessThan(stallion.id);
    return {
      studOwner,
      mareOwner,
      mare,
      stallion,
      press: options => ask(mareOwner, mode, { stallion, mare, fee, ...options }),
      paint: async colorName => {
        expect((await buy(studOwner, stallion.id, colorName)).status).toBe(200);
      },
    };
  }

  async function expectRefusedAndFree(press, status, body) {
    const before = await stud.everything();
    const answer = await press();
    expect({ status: answer.status, body: answer.body }).toEqual({ status, body });
    expect(await stud.everything()).toEqual(before);
  }

  async function expectWentThrough(answer, { mare, stallion }) {
    expect(answer.status).toBe(mode.done);
    expect(await prisma.breedingRecord.count({ where: { damId: mare.id, sireId: stallion.id } })).toBe(1);
  }

  /** What a refused press must leave: no breeding, no coins moved, nobody told. */
  async function expectNothingHappened({ studOwner, mareOwner, mare }) {
    expect(await prisma.breedingRecord.count({ where: { damId: mare.id } })).toBe(0);
    const owners = { in: [studOwner.id, mareOwner.id] };
    expect(await prisma.userTransaction.count({ where: { userId: owners } })).toBe(0);
    expect(await prisma.notification.count({ where: { userId: owners } })).toBe(0);
    expect(await prisma.horse.findUnique({ where: { id: mare.id } })).toMatchObject({
      inFoalSinceDate: null,
      pregnancySireId: null,
    });
  }

  describe('sent with the color on the page', () => {
    it('is refused and free after he got another shade, and goes through with the new one', async () => {
      const there = await pair({ fee: 650 });
      await there.paint('Copper Bay');
      await expectRefusedAndFree(() => there.press({ color: 'Golden Bay' }), 409, colorChangedAnswer);
      await expectWentThrough(await there.press({ color: 'Copper Bay' }), there);
    });

    it('goes through when he looks the same', async () => {
      const there = await pair({ fee: 650 });
      await expectWentThrough(await there.press({ color: 'Golden Bay' }), there);
    });

    it('names the fee when the fee and the color have both changed', async () => {
      const there = await pair({ fee: 650 });
      await there.paint('Copper Bay');
      const answer = await there.press({ fee: 600, color: 'Golden Bay' });
      expect(answer.status).toBe(409);
      expect(answer.body).toMatchObject({ code: 'studFeeChanged', data: { studFee: 650 } });
      await expectNothingHappened(there);
    });

    it.each([0, 650])(
      'is refused when a purchase ahead of it at the stallion goes through first (fee %s)',
      async fee => {
        const there = await pair({ fee });
        const [purchase, answer] = await inThisOrder(barrierClient, there.stallion.id, [
          () => buy(there.studOwner, there.stallion.id, 'Copper Bay'),
          () => there.press({ color: 'Golden Bay' }),
        ]);
        expect(purchase.status).toBe(200);
        expect({ status: answer.status, body: answer.body }).toEqual({
          status: 409,
          body: colorChangedAnswer,
        });
        await expectNothingHappened(there);
      },
    );

    it('names the fee when both change while it waits', async () => {
      const there = await pair();
      const { studOwner, stallion, mare } = there;
      const token = generateTestToken({ id: studOwner.id, email: studOwner.email, role: 'user' });
      const answer = await whileItWaits(
        barrierClient,
        horseRowLock(mare.id),
        () => there.press({ color: 'Golden Bay' }),
        async () => {
          await there.paint('Copper Bay');
          const listed = await listAtStud(token, stallion.id, { studFee: 700, mode: mode.listAs });
          expect(listed.status).toBe(200);
        },
      );
      expect(answer.status).toBe(409);
      expect(answer.body).toMatchObject({ code: 'studFeeChanged', data: { studFee: 700 } });
      await expectNothingHappened(there);
    });

    it('goes through when he is back in the shade it was sent with by the time it gets him', async () => {
      const there = await pair();
      const answer = await whileItWaits(
        barrierClient,
        horseRowLock(there.mare.id),
        () => there.press({ color: 'Golden Bay' }),
        async () => {
          await there.paint('Copper Bay');
          await there.paint('Golden Bay');
        },
      );
      await expectWentThrough(answer, there);
    });
  });

  describe('sent without a color, as by a page opened before this change', () => {
    it('goes through for a stallion in the shade of his birth', async () => {
      const there = await pair({ fee: 650 });
      await expectWentThrough(await there.press(), there);
    });

    it('is refused and free for a stallion who ever got another shade, his first one bought back included', async () => {
      const there = await pair({ fee: 650 });
      await there.paint('Copper Bay');
      await expectRefusedAndFree(() => there.press(), 409, colorChangedAnswer);
      await there.paint('Golden Bay');
      await expectRefusedAndFree(() => there.press(), 409, colorChangedAnswer);
    });

    it.each([
      ['one shade', ['Copper Bay']],
      ['another shade and his own again', ['Copper Bay', 'Golden Bay']],
    ])('is refused when his owner buys %s while it waits', async (_what, bought) => {
      const there = await pair();
      const answer = await whileItWaits(
        barrierClient,
        horseRowLock(there.mare.id),
        () => there.press(),
        async () => {
          for (const colorName of bought) {
            await there.paint(colorName);
          }
        },
      );
      expect({ status: answer.status, body: answer.body }).toEqual({
        status: 409,
        body: colorChangedAnswer,
      });
      await expectNothingHappened(there);
    });
  });

  describe('for a stallion shown without a color', () => {
    async function colorlessPair() {
      const there = await pair();
      await prisma.horse.update({ where: { id: there.stallion.id }, data: { phenotype: {} } });
      return there;
    }

    it('goes through when it says so', async () => {
      const there = await colorlessPair();
      await expectWentThrough(await there.press({ color: null }), there);
    });

    it('is refused when it names a color, as is no color for one who has one', async () => {
      const colorless = await colorlessPair();
      await expectRefusedAndFree(() => colorless.press({ color: 'Golden Bay' }), 409, colorChangedAnswer);
      const colored = await pair();
      await expectRefusedAndFree(() => colored.press({ color: null }), 409, colorChangedAnswer);
    });
  });

  it.each([
    ['a number', 7],
    ['a list', ['Golden Bay']],
    ['an object', { colorName: 'Golden Bay' }],
    ['true', true],
  ])('is not understood with %s for a color', async (_what, color) => {
    const there = await pair();
    const answer = await there.press({ color });
    expect(answer.status).toBe(400);
    expect(answer.body.success).toBe(false);
    await expectNothingHappened(there);
  });
});
