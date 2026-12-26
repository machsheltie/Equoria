/**
 * How a scheduled job gets started (Equoria-k8gaf): one job on the game's Eastern clock.
 */

import cron from 'node-cron';
import { gameTimeZone } from '../../utils/gameTime.mjs';

/**
 * Put one job on its schedule.
 *
 * @param {Object} job
 * @param {string} job.schedule - cron expression, read on the game's Eastern clock
 * @param {() => Promise<unknown>} job.start - one scheduled run
 * @returns {import('node-cron').ScheduledTask}
 */
export function scheduleCronJob({ schedule, start }) {
  return cron.schedule(
    schedule,
    async () => {
      await start();
    },
    { scheduled: false, timezone: gameTimeZone },
  );
}
