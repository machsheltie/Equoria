/**
 * Words for the Owner's outage tools (Equoria-puj1e.5). The server names
 * fields and refusals by code; the office never shows a code, only these.
 */

import { staffErrorMessage } from './staffMessages';
import { knownJobName } from './serverHealthWords';
import type { TimeBackJobRun } from '@/lib/api/staffTimeBack';
import type { ApiError } from '@/lib/http/types';

/** What each moved value is, in words, for "N <words>". */
const fieldWords: Record<string, string> = {
  'Horse.dateOfBirth': 'birth dates',
  'Horse.lastBredDate': 'last breedings',
  'Horse.inFoalSinceDate': 'pregnancies',
  'Horse.lastVettedDate': 'vet visits',
  'Horse.lastGroomed': 'groomings',
  'Horse.lastShod': 'shoeings',
  'Horse.lastFedDate': 'feedings',
  'Horse.tack.glitterSpray': 'Glitter Spray uses',
  'Horse.tack.groomingProducts': 'grooming product uses',
  'Horse.trainingCooldown': 'training waits',
  'TrainingLog.trainedAt': 'training sessions',
  'GroomAssignment.createdAt': 'groom assignments',
  'GroomAssignment.startDate': 'groom start dates',
  'GroomInteraction.timestamp': 'grooming records',
  'GroomInteraction.createdAt': 'grooming record dates',
  'StaffMarketplaceState.lastRefresh': 'staff market refreshes',
  'Show.closeDate': 'show closing dates',
  'Show.runDate': 'show dates',
  'ClubElection.startsAt': 'club election openings',
  'ClubElection.endsAt': 'club election closings',
  'Groom.feeUnpaidSince': 'unpaid groom fees',
  'Horse.hungerSince': 'hunger clocks',
  'FoalDevelopment.finalDayEvaluatedAt': 'foals’ last development days',
  'Rider.feeUnpaidSince': 'unpaid rider fees',
  'Rider.freeAgentSince': 'riders’ times as free agents',
  'GroomRetirementSchedule.noticeSentAt': 'groom retirement notices',
  'RiderRetirementSchedule.noticeSentAt': 'rider retirement notices',
  'HallOfFameRound.startsAt': 'Hall of Fame round openings',
  'HallOfFameRound.endsAt': 'Hall of Fame round closings',
  'Groom.careerWeeks': 'grooms’ years',
  'Rider.careerWeeks': 'riders’ years',
  'Trainer.careerWeeks': 'trainers’ years',
  'Horse.age': 'horse ages',
  'Horse.sex': 'horses that are fillies or colts again',
  'FoalDevelopment.currentDay': 'foal development days',
  'User.owedWeeklyClaims': 'weekly bank claims owed to players',
  'WeeklyRewardOwed.rows': 'weekly task rewards owed to players',
  'PremiumMembership.endsAt': 'Premium end dates',
  'PlayerJob.pickedAt': 'waits to change a job',
};

/** Counts that end something rather than move it: studLine says them in full. */
const endedKeys = ['Horse.studStatus', 'BreedingRecord.declined'];

/**
 * The stud listings a time-back ends, and the requests it declines for good. The same words
 * serve the preview (what would happen) and the given-back entry (what did).
 */
export function studLine(fields: Record<string, number> | undefined): string | null {
  const [listings, requests] = endedKeys.map((key) => fields?.[key] ?? 0);
  if (listings === 0) return null;
  const ended = `Stud listings ended because the horse is under 3 again: ${listings.toLocaleString()}.`;
  return requests === 0
    ? ended
    : `${ended} Waiting stud requests declined for good, even if you undo this: ${requests.toLocaleString()}.`;
}

/** "3 groomings" lines for every field with a non-zero count, in a stable order. */
export function movedLines(fields: Record<string, number> | undefined): string[] {
  if (!fields) return [];
  return Object.entries(fields)
    .filter(([key, count]) => count > 0 && !endedKeys.includes(key))
    .map(([key, count]) => `${count.toLocaleString()} ${fieldWords[key] ?? 'other dates'}`);
}

/**
 * Values the owner has not ruled on yet, which a time-back leaves alone. None
 * since owner ruling q383 (2026-11-18); a later one is named by its words above.
 */
export function unruledLine(keys: string[]): string | null {
  const words = [...new Set(keys.map((key) => fieldWords[key] ?? 'other dates'))];
  return words.length === 0 ? null : `Left alone until you rule on them: ${words.join(', ')}.`;
}

/**
 * Career counts a time-back leaves alone because the record of which staff aged
 * does not cover the whole outage (it started before that record was kept).
 */
export function unprovableLine(keys: string[] | undefined): string | null {
  const words = [...new Set((keys ?? []).map((key) => fieldWords[key] ?? 'other counts'))];
  return words.length === 0
    ? null
    : `Can't be given back for this outage, because the record of which staff aged is incomplete: ${words.join(', ')}. They stay as they are.`;
}

/** "2 days" / "5 hours" / "40 minutes" for a pause. */
export function pauseWords(seconds: number): string {
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  if (seconds >= 86_400) {
    const days = Math.floor(seconds / 86_400);
    const hours = Math.round((seconds % 86_400) / 3600);
    return hours > 0 ? `${plural(days, 'day')} ${plural(hours, 'hour')}` : plural(days, 'day');
  }
  if (seconds >= 3600) return plural(Math.round(seconds / 3600), 'hour');
  return plural(Math.max(1, Math.round(seconds / 60)), 'minute');
}

/** An outage time that never happened: 2:xx a.m. the night the clocks spring forward. */
export const skippedTimeWords =
  "That time doesn't exist on the night the clocks spring forward; pick a time outside 2:00–3:00 a.m.";

const byCode: Record<string, string> = {
  staffFreshCodeInvalid: 'That code is not right, or it has run out. Email yourself a new one.',
  staffCheckinRateLimited: 'Too many codes asked for. Wait a few minutes and try again.',
  staffFreshCodePurposeInvalid: 'That code could not be sent. Try again.',
  timeBackJobsNotHeld: 'Hold the nightly jobs first.',
  timeBackOverlaps: 'Part of this outage has already been given back.',
  timeBackStudRequestsChanged:
    'Players kept sending stud requests while this ran. Nothing changed; try again.',
  timeBackEndInFuture: 'The outage end cannot be in the future.',
  timeBackWindowTooLong: 'An outage longer than 30 days cannot be given back.',
  timeBackWindowInvalid: 'Enter when the outage began and ended; it must end after it began.',
  timeBackTimeSkipped: skippedTimeWords,
  timeBackTimeAmbiguous:
    'That time happens twice on the night the clocks go back; choose the first or the second.',
  timeBackAlreadyUndone: 'This one has already been undone.',
  timeBackNotFound: 'That time-back is no longer on the list.',
  jobsAlreadyHeld: 'The nightly jobs are already held.',
  jobsNotHeld: 'The nightly jobs are not held.',
  jobsHeld: 'The nightly jobs are held. Release them first, then deliver the foals.',
};

/** Plain description of a job run in the preview; a failed known job is named without showing a code. */
export function jobRunLine(run: TimeBackJobRun): string {
  if (run.status === 'error') {
    const name = knownJobName(run.jobName);
    return name ? `${name} reported an error and may not have finished.` : run.effect;
  }
  return run.effect;
}

/** The office's words for a refusal: the server's code first, then the shared copy. */
export function timeBackError(error: unknown): string {
  const code = typeof error === 'object' && error !== null ? (error as ApiError).code : undefined;
  if (typeof code === 'string' && byCode[code]) return byCode[code];
  return staffErrorMessage(error, { 403: 'Only the Owner can use these tools.' });
}
