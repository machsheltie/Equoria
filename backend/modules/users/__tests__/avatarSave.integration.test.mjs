/**
 * Equoria-e31ko.1 (slice 2): the avatar save service, the attire grant seam and the
 * fixture-purge removal seam, against the real equoria_test database, the real row
 * lock and the real validator. The real catalog stays `ready: false` until the art
 * lands, so successful saves pass the explicit test catalog fixture (design draft
 * R-10). No mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { saveAvatar, getOwnAvatar } from '../services/avatarSaveService.mjs';
import { grantAttireEntryTx, AttireGrantRefusedError } from '../services/attireEntryService.mjs';
import { purgeFixtureWardrobeTx } from '../services/attireFixturePurge.mjs';
import { avatarRefusals } from '../rules/avatarValidation.mjs';
import { avatarCatalog } from '../rules/avatarCatalog.mjs';
import { avatarTestCatalog, testLook } from './fixtures/avatarTestCatalog.mjs';

const cleanup = createCleanupTracker();
const catalog = avatarTestCatalog;
const catalogWithDefault = { ...avatarTestCatalog, defaultLook: testLook() };
let owner;
let other;

async function makeUser(label) {
  const suffix = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `testfixture-avatar-${label}-${suffix}@test.com`,
      username: `TestFixture-avatar-${label}-${suffix}`,
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Avatar',
      lastName: label,
      emailVerified: true,
    },
  });
  cleanup.add(async () => {
    await prisma.attireEntry.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }, `fixture user ${label}`);
  return user;
}

const grant = (userId, itemId, color, extra = {}) =>
  prisma.$transaction(tx =>
    grantAttireEntryTx(tx, { userId, itemId, color, origin: 'ownerGrant', ...extra }, { catalog }),
  );

const storedAvatar = async userId =>
  (await prisma.user.findUnique({ where: { id: userId }, select: { avatar: true } })).avatar;

const ownedEntryId = async (userId, itemId) => (await prisma.attireEntry.findFirst({ where: { userId, itemId } })).id;

beforeAll(async () => {
  owner = await makeUser('owner');
  other = await makeUser('other');
}, 30_000);

afterAll(() => cleanup.run(), 30_000);

describe('saveAvatar (service, fixture catalog)', () => {
  it('saves a valid starter look and returns the normalized document', async () => {
    const result = await saveAvatar(owner.id, testLook(), catalog);
    expect(result.ok).toBe(true);
    expect(await storedAvatar(owner.id)).toEqual(testLook());
  });

  it('avatarSaveRefusedUntilReady: a catalog that is not ready refuses every save and writes nothing', async () => {
    const before = await storedAvatar(owner.id);
    const notReady = { ...catalog, ready: false };
    const look = { ...testLook(), hairStyle: 'thair1', eyeColor: 'teye01' };
    const result = await saveAvatar(owner.id, look, notReady);
    expect(result).toEqual({ ok: false, reason: 'notOpen', message: avatarRefusals.notOpen });
    expect(await storedAvatar(owner.id)).toEqual(before);
  });

  it('the real catalog is not ready, so a save of a real-id look is refused and nothing is written', async () => {
    expect(avatarCatalog.ready).toBe(false);
    const result = await saveAvatar(other.id, avatarCatalog.defaultLook);
    expect(result.reason).toBe('notOpen');
    expect(await storedAvatar(other.id)).toBeNull();
  });

  it('refuses a player who does not exist', async () => {
    const result = await saveAvatar('00000000-0000-4000-8000-000000000000', testLook(), catalog);
    expect(result.ok).toBe(false);
  });

  it('refuses a non-starter piece worn without an entry, and keeps the stored look', async () => {
    const before = await storedAvatar(owner.id);
    const look = testLook();
    look.outfit.jacket = { item: 'tshow1', color: 'tcol01', entry: null };
    const result = await saveAvatar(owner.id, look, catalog);
    expect(result.ok).toBe(false);
    expect(await storedAvatar(owner.id)).toEqual(before);
  });

  it('saves an owned piece worn by its entry, and getOwnAvatar lists it with authored labels', async () => {
    await grant(owner.id, 'tshow1', 'tcol02');
    const entry = await ownedEntryId(owner.id, 'tshow1');
    const look = testLook();
    look.outfit.jacket = { item: 'tshow1', color: 'tcol02', entry };
    const result = await saveAvatar(owner.id, look, catalog);
    expect(result.ok).toBe(true);
    expect((await storedAvatar(owner.id)).outfit.jacket.entry).toBe(entry);

    const own = await getOwnAvatar(owner.id, catalog);
    expect(own.avatar.outfit.jacket.entry).toBe(entry);
    expect(own.entries).toEqual([
      { id: entry, itemId: 'tshow1', color: 'tcol02', itemLabel: 'Test option', colorLabel: 'Test option' },
    ]);
  });

  it('avatarOwnership: the same piece in a color she did not buy is refused', async () => {
    const entry = await ownedEntryId(owner.id, 'tshow1');
    const look = testLook();
    look.outfit.jacket = { item: 'tshow1', color: 'tcol01', entry };
    const result = await saveAvatar(owner.id, look, catalog);
    expect(result).toMatchObject({ ok: false, reason: 'colorNotOwned' });
  });

  it('cross-account: another player cannot wear her entry, and her avatar is untouched', async () => {
    const entry = await ownedEntryId(owner.id, 'tshow1');
    const look = testLook();
    look.outfit.jacket = { item: 'tshow1', color: 'tcol02', entry };
    const result = await saveAvatar(other.id, look, catalog);
    expect(result).toMatchObject({ ok: false, reason: 'pieceGone' });
    expect(await storedAvatar(other.id)).toBeNull();
    expect((await storedAvatar(owner.id)).outfit.jacket.entry).toBe(entry);
  });

  it("cross-account: getOwnAvatar never lists another player's entries", async () => {
    const own = await getOwnAvatar(other.id, catalog);
    expect(own).toEqual({ avatar: null, entries: [] });
  });

  it('a retired option she already wears still saves, and cannot be newly chosen by someone else', async () => {
    // The stored document is read inside the lock (previousDocument).
    await prisma.user.update({
      where: { id: other.id },
      data: { avatar: { ...testLook(), skinTone: 'tskin2' } },
    });
    const keep = { ...testLook(), skinTone: 'tskin2' };
    const kept = await saveAvatar(other.id, keep, catalog);
    expect(kept.reason).toBeUndefined();
    expect(await storedAvatar(other.id)).toEqual(keep);
    await prisma.user.update({ where: { id: other.id }, data: { avatar: null } });
    expect((await saveAvatar(other.id, keep, catalog)).ok).toBe(false);
  });
});

describe('saveAvatar versus removal: the User row lock (D-09a)', () => {
  it('a save waits for a holder of the User row lock, then sees the removal and refuses', async () => {
    const entry = await ownedEntryId(owner.id, 'tshow1');
    const worn = (await storedAvatar(owner.id)).outfit.jacket;
    expect(worn.entry).toBe(entry);

    let releaseHolder;
    const gate = new Promise(resolve => {
      releaseHolder = resolve;
    });
    let announceHolder;
    const holderLocked = new Promise(resolve => {
      announceHolder = resolve;
    });
    const holder = prisma.$transaction(
      async tx => {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${owner.id} FOR NO KEY UPDATE`;
        announceHolder((await tx.$queryRaw`SELECT pg_backend_pid() AS pid`)[0].pid);
        await gate;
        // The removal contract: in the same transaction, drop the entry and set the slot back.
        await tx.attireEntry.deleteMany({ where: { id: entry } });
        const stored = (await tx.user.findUnique({ where: { id: owner.id }, select: { avatar: true } })).avatar;
        await tx.user.update({
          where: { id: owner.id },
          data: { avatar: { ...stored, outfit: { ...stored.outfit, jacket: null } } },
        });
      },
      { timeout: 20_000, maxWait: 10_000 },
    );

    // Wait until the holder really holds the lock.
    const holderPid = await holderLocked;
    expect(holderPid).toBeDefined();

    const look = testLook();
    look.outfit.jacket = { item: 'tshow1', color: 'tcol02', entry };
    const saving = saveAvatar(owner.id, look, catalog);
    let settled = false;
    saving.finally(() => {
      settled = true;
    });

    // The save must be blocked behind the holder, not merely slow.
    let blocked = 0;
    for (let i = 0; i < 100 && blocked === 0; i += 1) {
      await new Promise(resolve => setTimeout(resolve, 50));
      const rows = await prisma.$queryRaw`
        SELECT count(*)::int AS blocked FROM pg_stat_activity
        WHERE ${holderPid}::int = ANY(pg_blocking_pids(pid))`;
      blocked = rows[0].blocked;
    }
    expect(blocked).toBeGreaterThan(0);
    expect(settled).toBe(false);

    releaseHolder();
    await holder;
    const result = await saving;
    expect(result).toMatchObject({ ok: false, reason: 'pieceGone' });
    expect((await storedAvatar(owner.id)).outfit.jacket).toBeNull();
  }, 40_000);
});

describe('grantAttireEntryTx (write seam)', () => {
  it('resolves to undefined and writes one entry with an attire id', async () => {
    const outcome = await prisma.$transaction(tx =>
      grantAttireEntryTx(
        tx,
        { userId: other.id, itemId: 'tshrt1', color: 'tcol01', origin: 'shop', originRef: 'ref-1' },
        { catalog },
      ),
    );
    expect(outcome).toBeUndefined();
    const rows = await prisma.attireEntry.findMany({ where: { userId: other.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ itemId: 'tshrt1', color: 'tcol01', origin: 'shop', originRef: 'ref-1' });
    expect(rows[0].id).toMatch(/^attire[a-z0-9]{10}$/);
  });

  it.each([
    ['an unknown item', { itemId: 'nosuch', color: 'tcol01', origin: 'shop' }],
    ['a color the item does not allow', { itemId: 'tshrt1', color: 'tcol03', origin: 'shop' }],
    ['an unknown origin', { itemId: 'tshrt1', color: 'tcol01', origin: 'gift' }],
    ['an empty originRef', { itemId: 'tshrt1', color: 'tcol01', origin: 'shop', originRef: '' }],
  ])("refuses %s with a fixed message and aborts the caller's transaction", async (_name, grantArgs) => {
    const before = await prisma.attireEntry.count({ where: { userId: other.id } });
    await expect(
      prisma.$transaction(async tx => {
        await grantAttireEntryTx(tx, { userId: other.id, ...grantArgs }, { catalog });
      }),
    ).rejects.toThrow(AttireGrantRefusedError);
    expect(await prisma.attireEntry.count({ where: { userId: other.id } })).toBe(before);
  });
});

describe('purgeFixtureWardrobeTx (removal seam)', () => {
  it('refuses bad input before touching anything', async () => {
    for (const args of [
      { userIds: [], anchorRefs: [] },
      { userIds: [owner.id, owner.id], anchorRefs: [] },
      { userIds: [owner.id], anchorRefs: 'x' },
      { userIds: ['00000000-0000-4000-8000-000000000000'], anchorRefs: [] },
    ]) {
      await expect(
        prisma.$transaction(tx => purgeFixtureWardrobeTx(tx, args, { catalog: catalogWithDefault })),
      ).rejects.toThrow('The wardrobe purge was refused');
    }
    expect(await prisma.attireEntry.count({ where: { userId: other.id } })).toBeGreaterThan(0);
  });

  it('refuses when someone outside the purge holds attire from an anchored origin', async () => {
    await grant(other.id, 'tboot1', 'tcol02', { originRef: 'anchor-1' });
    await expect(
      prisma.$transaction(tx =>
        purgeFixtureWardrobeTx(tx, { userIds: [owner.id], anchorRefs: ['anchor-1'] }, { catalog: catalogWithDefault }),
      ),
    ).rejects.toThrow('The wardrobe purge was refused');
    expect(await prisma.attireEntry.count({ where: { userId: other.id, originRef: 'anchor-1' } })).toBe(1);
  });

  it('deletes the wardrobe and puts worn pieces back: required slot to the starter, optional slot to none', async () => {
    const shirtEntry = await grant(owner.id, 'tshrt1', 'tcol01').then(() => ownedEntryId(owner.id, 'tshrt1'));
    const jacketEntry = await grant(owner.id, 'tshow1', 'tcol01').then(() =>
      prisma.attireEntry.findFirst({ where: { userId: owner.id, itemId: 'tshow1', color: 'tcol01' } }).then(r => r.id),
    );
    const look = testLook();
    look.outfit.shirt = { item: 'tshrt1', color: 'tcol01', entry: shirtEntry };
    look.outfit.jacket = { item: 'tshow1', color: 'tcol01', entry: jacketEntry };
    expect((await saveAvatar(owner.id, look, catalog)).ok).toBe(true);

    await prisma.$transaction(tx =>
      purgeFixtureWardrobeTx(tx, { userIds: [owner.id], anchorRefs: [] }, { catalog: catalogWithDefault }),
    );

    expect(await prisma.attireEntry.count({ where: { userId: owner.id } })).toBe(0);
    const after = await storedAvatar(owner.id);
    expect(after.outfit.shirt).toEqual(testLook().outfit.shirt);
    expect(after.outfit.jacket).toBeNull();
    // Another player's wardrobe is untouched.
    expect(await prisma.attireEntry.count({ where: { userId: other.id } })).toBeGreaterThan(0);
  });
});
