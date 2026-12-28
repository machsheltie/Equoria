/**
 * Words for the Owner's Premium Token gifts (Equoria-li9s4.2). The server refuses by code; the
 * office never shows a code or the server's sentence, only these.
 */

import type { TokenGift } from '@/lib/api/staffPremiumTokens';
import { formatDate } from '@/lib/formatDate';
import type { ApiError } from '@/lib/http/types';
import { staffErrorMessage } from './staffMessages';

export const onlyPlayers = 'Tokens go only to player accounts.';
export const walletFull = 'That is more tokens than one player can hold.';
export const earlierGiftWentThrough =
  'Your earlier gift already went through. Check the list before giving more.';

const byCode = new Map([
  ['recipientNotAPlayer', onlyPlayers],
  ['playerNotFound', 'That player could not be found.'],
  ['grantNotFound', 'That gift could not be found.'],
  ['walletFull', walletFull],
  ['operationKeyReused', earlierGiftWentThrough],
  ['alreadyTakenBack', 'That gift was already taken back.'],
  ['changedMeanwhile', 'This changed a moment ago. Look again.'],
]);

export function premiumTokenError(error: unknown): string {
  const code = (error as Partial<ApiError> | null)?.code;
  return byCode.get(code ?? '') ?? staffErrorMessage(error);
}

export const numberWords = (count: number) => count.toLocaleString('en-US');

/** '1 token', '5 tokens', '5 monthly tokens'. */
export const tokenWords = (count: number, kind = '') =>
  `${numberWords(count)} ${kind}${count === 1 ? 'token' : 'tokens'}`;

/** '5 Premium Tokens'. */
export const premiumTokenWords = (count: number) =>
  `${numberWords(count)} Premium ${count === 1 ? 'Token' : 'Tokens'}`;

const longDate = { year: 'numeric', month: 'long', day: 'numeric' } as const;

/** '5 tokens from you, December 25, 2026'. */
export function giftWords({ tokens, from, givenAt }: TokenGift): string {
  const what =
    from === 'gift'
      ? `${tokenWords(tokens)} from you`
      : tokenWords(tokens, from === 'membership' ? 'monthly ' : '');
  return `${what}, ${formatDate(givenAt, longDate)}`;
}

/** 'You gave Moonrise 5 Premium Tokens', from what the ledger entry keeps. */
export function tokenLedgerWords(actor: string, target: string, after: Record<string, unknown>) {
  const player = typeof after.username === 'string' ? after.username : target;
  const tokens = Number(after.tokens);
  if (after.action === 'gave') {
    return `${actor} gave ${player} ${premiumTokenWords(tokens)}`;
  }
  const writtenOff = Number(after.writtenOff);
  const rest = writtenOff > 0 ? ` and wrote off ${numberWords(writtenOff)}` : '';
  return `${actor} took back ${premiumTokenWords(tokens)} from ${player}${rest}`;
}
