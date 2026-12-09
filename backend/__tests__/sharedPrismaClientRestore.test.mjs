/**
 * The shared-client guard in PrismaCleanupEnvironment puts every replaced
 * member back before the next file runs (Equoria-yz5t1). One member that cannot
 * be reassigned must not leave the members after it replaced.
 */
import { describe, expect, it } from '@jest/globals';
import { restoreSharedPrismaClient } from '../tests/config/PrismaCleanupEnvironment.mjs';

describe('restoreSharedPrismaClient', () => {
  it('restores every other member when one cannot be put back, and names both', () => {
    const realFind = () => 'real find';
    const realUpdate = () => 'real update';
    const locked = Object.freeze({ findMany: () => 'fake find' });
    const delegate = { update: () => 'fake update' };
    const snapshot = {
      entries: [
        { owner: locked, key: 'findMany', label: 'prisma.locked.findMany', original: realFind },
        { owner: delegate, key: 'update', label: 'prisma.delegate.update', original: realUpdate },
      ],
    };

    const replaced = restoreSharedPrismaClient(snapshot);

    expect(delegate.update).toBe(realUpdate);
    expect(replaced).toHaveLength(2);
    expect(replaced[0]).toMatch(/^prisma\.locked\.findMany \(could not be restored: /);
    expect(replaced[1]).toBe('prisma.delegate.update');
  });
});
