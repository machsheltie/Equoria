/**
 * Equoria-e31ko.2 (slice 2): the crest save service against the real equoria_test
 * database, the real row lock and the real validator. The real catalog stays
 * `ready: false` until the art lands (CD-14), so successful saves pass the explicit test
 * catalog fixture (design draft CR-10). No mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { saveCrest, getOwnCrest } from '../services/crestSaveService.mjs';
import { getPublicPlayerProfileByUsername } from '../services/publicPlayerProfileService.mjs';
import { crestRefusals } from '../rules/crestValidation.mjs';
import { crestCatalog } from '../rules/crestCatalog.mjs';
import { crestTestCatalog, testCrest } from './fixtures/crestTestCatalog.mjs';

const cleanup = createCleanupTracker();
const catalog = crestTestCatalog;
let owner;
let other;

async function makeUser(label) {
  const suffix = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `testfixture-crest-${label}-${suffix}@test.com`,
      username: `TestFixture-crest-${label}-${suffix}`,
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Crest',
      lastName: label,
      emailVerified: true,
    },
  });
  cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), `fixture user ${label}`);
  return user;
}

const storedCrest = async userId =>
  (await prisma.user.findUnique({ where: { id: userId }, select: { stableCrest: true } })).stableCrest;

beforeAll(async () => {
  owner = await makeUser('owner');
  other = await makeUser('other');
}, 30_000);

afterAll(() => cleanup.run(), 30_000);

describe('saveCrest (service, fixture catalog)', () => {
  it('a new player has no crest', async () => {
    expect(await storedCrest(owner.id)).toBeNull();
    expect(await getOwnCrest(owner.id, catalog)).toBeNull();
  });

  it('saves a valid crest and stores exactly the normalized document', async () => {
    const result = await saveCrest(owner.id, testCrest(), catalog);
    expect(result.ok).toBe(true);
    expect(await storedCrest(owner.id)).toEqual(testCrest());
    expect(await storedCrest(other.id)).toBeNull();
  });

  it('saving again replaces the whole document (idempotent, no merge)', async () => {
    const next = { ...testCrest(), shape: 'tshap2', emblem: null, bannerCut: 'tcut02' };
    expect((await saveCrest(owner.id, next, catalog)).ok).toBe(true);
    expect(await storedCrest(owner.id)).toEqual(next);
    expect((await saveCrest(owner.id, next, catalog)).ok).toBe(true);
    expect(await storedCrest(owner.id)).toEqual(next);
  });

  it('crestSaveRefusedUntilReady: a catalog that is not ready refuses every save and writes nothing', async () => {
    const before = await storedCrest(owner.id);
    const result = await saveCrest(owner.id, testCrest(), { ...catalog, ready: false });
    expect(result).toEqual({ ok: false, reason: 'notOpen', message: crestRefusals.notOpen });
    expect(await storedCrest(owner.id)).toEqual(before);
  });

  it('the real catalog is not ready, so a save is refused and nothing is written', async () => {
    expect(crestCatalog.ready).toBe(false);
    const result = await saveCrest(other.id, testCrest());
    expect(result.reason).toBe('notOpen');
    expect(await storedCrest(other.id)).toBeNull();
  });

  it('refuses a player who does not exist', async () => {
    const result = await saveCrest('00000000-0000-4000-8000-000000000000', testCrest(), catalog);
    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('a refused document leaves the stored crest untouched and echoes nothing', async () => {
    const before = await storedCrest(owner.id);
    const bad = { ...testCrest(), shape: 'nosuchid' };
    const result = await saveCrest(owner.id, bad, catalog);
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('nosuchid');
    expect(await storedCrest(owner.id)).toEqual(before);
  });

  it('an image field or a free hex color is refused and never stored', async () => {
    const before = await storedCrest(owner.id);
    expect((await saveCrest(owner.id, { ...testCrest(), crestUrl: 'https://x.test/a.png' }, catalog)).ok).toBe(false);
    expect((await saveCrest(owner.id, { ...testCrest(), crestColor: '#ff0000' }, catalog)).ok).toBe(false);
    expect(await storedCrest(owner.id)).toEqual(before);
  });

  it('a saved crest is the signed-in player only: saving for one player never touches another', async () => {
    expect((await saveCrest(other.id, { ...testCrest(), emblem: 'temb02' }, catalog)).ok).toBe(true);
    expect((await storedCrest(owner.id)).emblem).toBeNull();
    expect((await storedCrest(other.id)).emblem).toBe('temb02');
  });
});

describe('retired parts (CD-11)', () => {
  it('a retired emblem is kept on edit when the stored crest already holds it, and refused when chosen fresh', async () => {
    const kept = await makeUser('retired');
    // Stored directly: no catalog could have let her choose it fresh.
    await prisma.user.update({
      where: { id: kept.id },
      data: { stableCrest: { ...testCrest(), emblem: 'temb04' } },
    });
    const recolored = { ...testCrest(), emblem: 'temb04', crestColor: 'tchar1', textColor: 'tivor1' };
    expect((await saveCrest(kept.id, recolored, catalog)).ok).toBe(true);
    expect((await storedCrest(kept.id)).emblem).toBe('temb04');
    // The own read carries the retired part's render data.
    expect((await getOwnCrest(kept.id, catalog)).retired).toEqual({ emblem: { label: 'Test option' } });

    const fresh = { ...testCrest(), emblem: 'temb04' };
    expect((await saveCrest(owner.id, fresh, catalog)).ok).toBe(false);
  });
});

describe('saveCrest: the User row lock (CD-15)', () => {
  it('a save waits for a holder of the User row lock, then reads what the holder wrote', async () => {
    const racer = await makeUser('racer');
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
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${racer.id} FOR NO KEY UPDATE`;
        announceHolder((await tx.$queryRaw`SELECT pg_backend_pid() AS pid`)[0].pid);
        await gate;
        // While she holds the lock, a crest that keeps a retired emblem is stored.
        await tx.user.update({
          where: { id: racer.id },
          data: { stableCrest: { ...testCrest(), emblem: 'temb04' } },
        });
      },
      { timeout: 20_000, maxWait: 10_000 },
    );
    const holderPid = await holderLocked;

    // Choosing the retired emblem is allowed only if the stored crest (read under the
    // lock, after the holder commits) already holds it.
    const saving = saveCrest(racer.id, { ...testCrest(), emblem: 'temb04', crestColor: 'tchar1' }, catalog);
    let settled = false;
    saving.finally(() => {
      settled = true;
    });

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
    expect(result.ok).toBe(true);
    expect((await storedCrest(racer.id)).crestColor).toBe('tchar1');
  }, 40_000);

  it('crestConcurrentSave: two simultaneous saves end with one complete document, never a mix', async () => {
    const racer = await makeUser('concurrent');
    const first = { ...testCrest(), shape: 'tshap1', emblem: 'temb01', bannerCut: 'tcut01' };
    const second = { ...testCrest(), shape: 'tshap2', emblem: 'temb02', bannerCut: 'tcut02' };
    const [a, b] = await Promise.all([saveCrest(racer.id, first, catalog), saveCrest(racer.id, second, catalog)]);
    expect(a.ok && b.ok).toBe(true);
    expect([first, second]).toContainEqual(await storedCrest(racer.id));
  }, 30_000);
});

describe('public profile crest (CR-08)', () => {
  it('shows the allow-listed crest of a player who has one, and null for one who has none', async () => {
    const withCrest = await makeUser('profile');
    await prisma.user.update({
      where: { id: withCrest.id },
      // A key the projection never names rides in storage: it must not come out.
      data: { stableCrest: { ...testCrest(), grantRef: 'secret-ref', userId: withCrest.id } },
    });
    const shown = await getPublicPlayerProfileByUsername(withCrest.username);
    expect(shown.crest).toMatchObject({ version: 1, shape: 'tshap1', emblem: 'temb01' });
    expect(JSON.stringify(shown)).not.toContain('secret-ref');
    expect(Object.keys(shown.crest)).not.toContain('grantRef');
    expect(Object.keys(shown.crest)).not.toContain('userId');

    const bare = await makeUser('nocrest');
    const without = await getPublicPlayerProfileByUsername(bare.username);
    expect(without.crest).toBeNull();
  });

  it('a stored version this server does not know shows as no crest', async () => {
    const odd = await makeUser('oddversion');
    await prisma.user.update({
      where: { id: odd.id },
      data: { stableCrest: { ...testCrest(), version: 7 } },
    });
    expect((await getPublicPlayerProfileByUsername(odd.username)).crest).toBeNull();
  });
});
