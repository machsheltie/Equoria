/**
 * Compile-time contracts for API-derived feature views.
 *
 * These assertions intentionally stay next to the canonical API DTOs so a
 * legacy feature type cannot quietly widen a request or make a pregnancy
 * response look like an immediately-created foal.
 */

import { describe, expectTypeOf, it } from 'vitest';
import type { BreedRequest, BreedResponse, Foal, TrainableHorse } from '../types';
import type { TrainableHorseView } from '../../utils/training-utils';
import * as breedingTypes from '../../../types/breeding';
import type { HorseSex } from '../../../types/breeding';

const validBreedRequest: BreedRequest = { sireId: 1, damId: 2 };

// @ts-expect-error userId belongs to the authenticated session, not this body.
const requestWithUserId: BreedRequest = { ...validBreedRequest, userId: 'player-1' };

// @ts-expect-error studFee is not part of the public pair request.
const requestWithStudFee: BreedRequest = { ...validBreedRequest, studFee: 250 };

// A pregnancy starts now and the foal is created by the later foaling job.
const validPregnancyResponse: BreedResponse = {
  pregnancyStarted: true,
  sireId: 1,
  damId: 2,
  foalDueDate: '2027-01-08T00:00:00.000Z',
};

void requestWithUserId;
void requestWithStudFee;
void validPregnancyResponse;

describe('API-derived frontend contracts', () => {
  it('keeps breeding requests session-owned and pregnancy responses foal-optional', () => {
    expectTypeOf<BreedRequest>().toEqualTypeOf<{ sireId: number; damId: number }>();
    expectTypeOf<BreedResponse['foal']>().toEqualTypeOf<Foal | undefined>();
  });

  it('derives the training feature view from the trainable-horse DTO', () => {
    expectTypeOf<TrainableHorseView>().toMatchTypeOf<
      Pick<
        TrainableHorse,
        'id' | 'name' | 'age' | 'ageYears' | 'ineligibleReason' | 'nextEligibleAt'
      >
    >();
  });

  it('keeps the shared breeding module limited to the canonical sex vocabulary', () => {
    expectTypeOf<HorseSex>().toEqualTypeOf<'Stallion' | 'Mare' | 'Colt' | 'Filly'>();
    expect(Object.keys(breedingTypes)).toEqual([]);
  });
});
