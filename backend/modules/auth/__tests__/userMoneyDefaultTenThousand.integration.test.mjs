/**
 * Equoria-thjb9: the database default for User.money is 10,000, so an account
 * created without naming a balance starts with the same 10,000 public signup
 * grants (authConstants.mjs starterMoney).
 *
 * Real database: the lane DB has the migrations applied, so this reads the
 * column default the schema actually produced. No mocks.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const MEMORY_LIMIT_BYTES = 1.5 * 1024 * 1024 * 1024;

describe('Equoria-thjb9: User.money database default', () => {
  const cleanup = createCleanupTracker();

  afterAll(async () => {
    await cleanup.run();
    expect(process.memoryUsage().rss).toBeLessThan(MEMORY_LIMIT_BYTES);
  }, 60000);

  it('a user created without a money value reads 10000 from the database', async () => {
    const tag = randomBytes(6).toString('hex');
    const user = await prisma.user.create({
      data: {
        username: `TestFixture-thjb9-${tag}`,
        email: `thjb9-${tag}@example.test`,
        password: 'not-a-real-hash',
        firstName: 'Default',
        lastName: 'Balance',
      },
    });
    cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'default-balance account');

    const persisted = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(persisted.money).toBe(10000);
  });
});
