/**
 * The words on a button that enters a show and takes its fee: the fee is on the button,
 * with no confirm page (owner ruling 2026-10-26).
 */
export function entryFeeLabel(fee: number): string {
  return fee > 0 ? `Enter for ${fee.toLocaleString('en-US')} EQ` : 'Enter for free';
}
