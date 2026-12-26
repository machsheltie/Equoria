/**
 * What a horse in the player's own stable list is offered for right now (Equoria-m2jpv.2):
 * the sale and stud terms the server's marketTermsOf works out. The server stays the judge.
 */
import type { HorseListItemDto } from '@/lib/api-client';
import type { StudStanding } from '@/hooks/api/useStuds';
import { maxBreedingAge, minBreedingAge } from '@/pages/horse-detail/stud/studBreeding';
import { isMaleHorseSex } from '@/lib/utils';

export interface HorseTerms {
  sale: { price: number } | null;
  stud: { mode: 'public' | 'private'; fee: number } | null;
}

export function standingOf(studStatus: string | null | undefined): StudStanding {
  if (studStatus === 'At Public Stud') return 'public';
  if (studStatus === 'At Private Stud') return 'private';
  return 'none';
}

export function listingTermsOf(horse: HorseListItemDto): HorseTerms {
  const standing = standingOf(horse.studStatus);
  const canStand =
    isMaleHorseSex(horse.sex) &&
    horse.ageYears >= minBreedingAge &&
    horse.ageYears <= maxBreedingAge;
  return {
    sale: horse.forSale ? { price: horse.salePrice ?? 0 } : null,
    stud: canStand && standing !== 'none' ? { mode: standing, fee: horse.studFee ?? 0 } : null,
  };
}
