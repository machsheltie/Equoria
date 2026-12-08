/**
 * resultsOfPlayer fails closed (Equoria-jea5a): Prisma reads an `undefined`
 * filter value as "no filter", so scoping by a missing player id must throw
 * rather than return a filter that matches every player's results. The rows it
 * selects are proven against the database in
 * backend/__tests__/resultsWithoutEntrant.integration.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import { resultsOfPlayer } from '../index.mjs';

describe('resultsOfPlayer (Equoria-jea5a)', () => {
  it.each([undefined, null, '', 42])('refuses a missing or malformed player id (%p)', badId => {
    expect(() => resultsOfPlayer(badId)).toThrow('A player id is required');
  });
});
