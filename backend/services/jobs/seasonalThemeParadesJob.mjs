/**
 * Monthly event Parades job descriptor (Equoria-ni6lx, owner ruling Q-DESK-968 B).
 *
 * The game opens the set of Parades on the month's theme on the 1st of the month (Eastern),
 * once the theme is published. openThemeParades opens a theme's set once, so every other
 * run of the month does nothing.
 *
 * Schedule: hourly at :04, a minute no other job starts on, so the set opens at 00:04 on the
 * 1st and a run lost to a deploy costs an hour. Publishing a theme later in its month opens
 * the set at once (themeParadePort.mjs); if that fails, this job opens it.
 * Each run then gives the winners of settled theme shows their piece, once per show
 * (Equoria-4m2ca.7), and posts the News that is due (Equoria-4m2ca.1): a set opened, its last
 * call, its entries closed. Each is posted once, however often the job runs. From the 20th to
 * the 22nd it also reminds the Head Admin when next month has no published theme
 * (Equoria-4m2ca.2). None of these steps holds back the next: a failure is thrown at the end
 * (Equoria-4m2ca.13).
 *
 * Advisory-locked so one replica runs it. 2h staleness, like the other hourly jobs.
 */
import logger from '../../utils/logger.mjs';
import {
  collectSeasonalShowNews,
  giveThemeShowPrizes,
  openThemeParades,
} from '../../modules/competition/index.mjs';
import { postGameNewsEntries } from '../../modules/news/index.mjs';
import { remindOfUnpublishedTheme } from '../../modules/economy/index.mjs';

/** A failure propagates, so the cron monitor records the run as an error. */
export async function runSeasonalThemeParades(input) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (input?.runSeasonalThemeParades) {
    return input.runSeasonalThemeParades();
  }
  // Only a real Date is honoured as the clock.
  const now = input?.now instanceof Date ? input.now : undefined;
  let result;
  const failures = [];
  try {
    result = await openThemeParades({ now });
    if (result.opened.length > 0) {
      logger.info(
        `[seasonalThemeParades] opened ${result.opened.length} Parades for ${result.monthKey}`,
      );
    }
  } catch (error) {
    failures.push(error);
    logger.error(`[seasonalThemeParades] could not open the month's Parades: ${error.message}`);
  }
  // Read after opening, so a set opened by this run is announced by it.
  const runAt = now ?? new Date();
  try {
    const { given } = await giveThemeShowPrizes({ now: runAt });
    if (given > 0) {
      logger.info(`[seasonalThemeParades] gave ${given} theme show prizes`);
    }
  } catch (error) {
    failures.push(error);
    logger.error(`[seasonalThemeParades] could not give every theme show prize: ${error.message}`);
  }
  try {
    await remindOfUnpublishedTheme({ now: runAt });
  } catch (error) {
    failures.push(error);
    logger.error(`[seasonalThemeParades] could not remind the Head Admin: ${error.message}`);
  }
  const news = await collectSeasonalShowNews(runAt);
  for (const [postType, entries] of Object.entries(news)) {
    await postGameNewsEntries(postType, entries, runAt);
  }
  if (failures.length > 0) {
    throw failures[0]; // each is in the log
  }
  return result;
}

export default Object.freeze({
  jobName: 'seasonalThemeParades',
  schedule: '4 * * * *',
  applyLock: true,
  staleAfterMs: 2 * 60 * 60 * 1000,
  run: runSeasonalThemeParades,
});
