/**
 * Words for the Owner's Premium memberships (Equoria-hoawb.3, owner ruling Q-DESK-1045). The server
 * refuses by code; the office never shows a code or the server's sentence, only these.
 */

import type { PlayerPremium, PremiumLevel, PremiumMember } from '@/lib/api/staffPremium';
import { formatDate } from '@/lib/formatDate';
import type { ApiError } from '@/lib/http/types';
import { numberWords, premiumTokenWords } from './premiumTokenWords';
import { staffErrorMessage } from './staffMessages';

/** The three levels by number. The ledger keeps only the number. */
export const levelNames: Readonly<Record<number, string>> = {
  1: 'Lantern',
  2: 'Moonlight',
  3: 'Starlight',
};

export const onlyPlayers = 'Premium goes only to player accounts.';
export const changedMeanwhile = 'This changed a moment ago. Look again.';
export const tooManyMonths = 'That is too many months.';

const byCode = new Map([
  ['changedMeanwhile', changedMeanwhile],
  ['premiumEnded', 'This Premium has ended. Give it again to start a new one.'],
  ['alreadyPremium', 'This player already has Premium.'],
  ['recipientNotAPlayer', onlyPlayers],
  ['playerNotFound', 'That player could not be found.'],
  ['tooManyMonths', tooManyMonths],
  ['walletFull', 'This player cannot hold more tokens.'],
]);

/** The words for a refusal the server names, or undefined for any other failure. */
export const premiumRefusal = (error: unknown) =>
  byCode.get((error as Partial<ApiError> | null)?.code ?? '');

export const premiumError = (error: unknown) => premiumRefusal(error) ?? staffErrorMessage(error);

const longDate = { year: 'numeric', month: 'long', day: 'numeric' } as const;
export const dayWords = (instant: string) => formatDate(instant, longDate);

/** '1 month', '3 months'. */
export const monthWords = (count: number) =>
  `${numberWords(count)} ${count === 1 ? 'month' : 'months'}`;

/** 'Moonrise has Moonlight Premium until January 28, 2027.' */
export function premiumSentence({ username, membership }: PlayerPremium): string {
  if (!membership) return `${username} has no Premium.`;
  const { level, endsAt, active } = membership;
  const premium = `${levelNames[level]} Premium`;
  return active
    ? `${username} has ${premium} until ${dayWords(endsAt)}.`
    : `${username} had ${premium}. It ended ${dayWords(endsAt)}.`;
}

/** 'Moonrise: Moonlight, until January 28, 2027' */
export const memberWords = ({ username, level, endsAt }: PremiumMember) =>
  `${username}: ${levelNames[level]}, until ${dayWords(endsAt)}`;

/** '15 shows a week, 2 Premium Tokens a month, 10,000 EQ of pay a week.' */
export const levelWords = ({ weeklyShows, monthlyTokens, weeklyPay }: PremiumLevel) =>
  `${numberWords(weeklyShows)} shows a week, ${premiumTokenWords(monthlyTokens)} a month, ` +
  `${numberWords(weeklyPay)} EQ of pay a week.`;

type Kept = Record<string, unknown>;

/** 'You gave Moonrise 3 months of Moonlight Premium', from what the ledger entry keeps. */
export function premiumLedgerWords(actor: string, target: string, before: Kept, after: Kept) {
  const player = typeof after.username === 'string' ? after.username : target;
  const level = levelNames[Number(after.level)];
  const months = monthWords(Number(after.months));
  switch (after.action) {
    case 'gave':
      return `${actor} gave ${player} ${months} of ${level} Premium`;
    case 'added':
      return `${actor} added ${months} to ${player}'s Premium`;
    case 'changedLevel':
      return `${actor} changed ${player}'s Premium from ${levelNames[Number(before.level)]} to ${level}`;
    default:
      return `${actor} ended ${player}'s Premium`;
  }
}
