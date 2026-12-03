/**
 * canTrain wraps a rejection from the eligibility read (Equoria-5pjex).
 *
 * canTrain's catch used to be dead for database failures: it returned the
 * eligibility promise without `await`, so a rejection escaped raw. A real
 * failure through real code: a horse id too large for the Int column, which
 * the database layer refuses. Real DB, no mocks, nothing written.
 */

import { describe, it, expect } from '@jest/globals';
import { canTrain, trainHorse } from '../controllers/trainingController.mjs';

const impossibleHorseId = 99999999999; // beyond the 32-bit Int id column

describe('canTrain error shape (real database refusal)', () => {
  it('wraps the database rejection with the eligibility prefix and keeps the cause', async () => {
    let caught;
    try {
      await canTrain(impossibleHorseId, 'Dressage');
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(Error);
    expect(caught.message).toMatch(/^Training eligibility check failed: /);
    expect(caught.cause).toBeInstanceOf(Error);
    expect(caught.message).toContain(caught.cause.message);
  });

  it('trainHorse surfaces the same failure as a single training failure', async () => {
    await expect(trainHorse(impossibleHorseId, 'Dressage')).rejects.toThrow(
      /^Training failed: Training eligibility check failed: /,
    );
  });
});
