/**
 * Words for the Head Admin's seasonal scheduling (Equoria-m1wpx, slice 8). The server
 * refuses by code; the office never shows a code or the server's sentence, only these.
 */

import { staffErrorMessage } from './staffMessages';
import type { ApiError } from '@/lib/http/types';

const byCode: Record<string, string> = {
  monthKey: 'That month is not one the game can schedule.',
  themeName: 'Give the theme a name of up to 120 characters.',
  themeStory: 'The story is too long. Keep it under about 4,000 characters.',
  themeItems: 'Pick each tack piece only once, and no more than 50 pieces.',
  themeItemRefused:
    'One of those pieces does not score in shows yet, so it cannot be a theme piece or a reward.',
  themeExists: 'Someone saved this theme a moment ago. Reload it and look again.',
  themeItemsFrozen:
    'This month has started, so its pieces can no longer be set or changed. The name and story still can.',
  themeItemInUse:
    'A week already gives one of those pieces as its reward, so that piece must stay in the theme.',
  themeParades:
    'Choose a discipline for each Parade and an entry fee, a whole number from 0 to 100,000.',
  paradesOpened: 'This month’s Parades have opened, so they can no longer be changed.',
  noTheme: 'There is no theme for that month yet.',
  alreadyPublished: 'That theme is already published.',
  monthOver: 'That month is over, so it can no longer be changed.',
  themeNoItems: 'Choose at least one tack piece before publishing the theme.',
  weekKey: 'That is not the Monday of a week.',
  weekStarted: 'That week has started, so its tasks and reward are fixed.',
  taskList:
    'Those five tasks are not allowed together. Each must be a different sort of task, and at least four must be ones an ordinary stable can finish: grooming, training, entering shows or shoeing, at the small sizes.',
  rewardItem: 'Choose the theme piece that is this week’s reward.',
  rewardRefused: 'That piece does not score in shows yet, so it cannot be a weekly reward.',
  rewardNotInTheme: 'The reward must be one of this month’s theme pieces.',
  themeNotPublished: 'Publish the month’s theme before setting its weeks.',
  weekInUse: 'Players already have progress or rewards for this week, so it is fixed.',
  weekExists: 'Someone saved this week a moment ago. Reload it and look again.',
};

/** The office's words for a refusal: the server's code first, then the shared copy. */
export function seasonalError(error: unknown): string {
  const code = typeof error === 'object' && error !== null ? (error as ApiError).code : undefined;
  if (typeof code === 'string' && byCode[code]) return byCode[code];
  return staffErrorMessage(error, {
    403: 'Only the Head Admin can schedule seasonal content.',
    409: 'That could not be saved because something changed. Reload and look again.',
    422: 'That could not be saved as written. Check the pieces and tasks and try again.',
  });
}

const monthNames = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** '2026-12' as 'December 2026'. */
export function monthWords(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number);
  return `${monthNames[month - 1] ?? monthKey} ${year}`;
}

/** '2026-12-07' as 'Monday 7 December'. */
export function weekWords(weekKey: string): string {
  const [, month, day] = weekKey.split('-').map(Number);
  return `Monday ${day} ${monthNames[month - 1]}`;
}

/** The month after a 'YYYY-MM' month. */
export function nextMonthKey(monthKey: string, by = 1): string {
  const [year, month] = monthKey.split('-').map(Number);
  const index = year * 12 + (month - 1) + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}
