/**
 * Prestige rank catch-up job descriptor (Equoria-jyf8c.5).
 *
 * A show gives its horses their Prestige ranks when it settles. This job gives a rank to any horse
 * that has earned one and was missed, such as when an older version of the server settled the show
 * during an update. It looks at every horse every night, so a missed night is made up by the next.
 *
 * Then it gives the Laurel Gold of every overall rank that has not had it (Equoria-hmm14.6), also
 * on a night when a horse could not be judged. Last, and also when one of those failed for a horse,
 * it tells the owners of new ranks: one bell notice for each horse (Equoria-bh5ex).
 *
 * Schedule: 05:25 Eastern, a minute no other job starts on, well after the nightly shows (03:00).
 */
import { grantLaurelGold } from '../../modules/crafting/index.mjs';
import {
  catchUpHorsePrestigeRanks,
  tellOwnersOfPrestigeRanks,
} from '../../modules/horses/index.mjs';
import logger from '../../utils/logger.mjs';

/** What went wrong in one part of the job, naming the first horse; null when nothing did. */
function problemOf(words, failed) {
  if (failed.length === 0) {
    return null;
  }
  const [{ horseId, message }] = failed;
  return `${words}: ${failed.length}. First, horse ${horseId}: ${message}`;
}

/** What went wrong in the Laurel Gold part, also when it failed before its first horse. */
async function laurelGoldProblem(input) {
  try {
    const { failed } = await grantLaurelGold(input);
    return problemOf('Horses whose Laurel Gold could not be given', failed);
  } catch (error) {
    logger.error('[laurelGold] The run failed before its first horse', error);
    return `Laurel Gold could not be given: ${error.message}`;
  }
}

/** What went wrong in telling the owners, also when it failed before its first horse. */
async function noticesProblem(input) {
  try {
    const { failed } = await tellOwnersOfPrestigeRanks(input);
    return problemOf('Horses whose owners could not be told of a Prestige rank', failed);
  } catch (error) {
    logger.error('[prestigeRankNotices] The run failed before its first horse', error);
    return `Owners could not be told of Prestige ranks: ${error.message}`;
  }
}

/**
 * Rejects when a horse could not be judged or paid or its owner told, after every other horse was, so the run is
 * recorded as failed and names the first one (Equoria-jyf8c.5).
 * @param {{ horseIds: number[] }} [input] only these horses; the nightly run passes nothing
 * @returns {Promise<object>} the report of the rank catch-up
 */
export async function runPrestigeRankCatchUp(input) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (input?.runPrestigeRankCatchUp) {
    return input.runPrestigeRankCatchUp();
  }
  const ranks = await catchUpHorsePrestigeRanks(input);
  const problems = [
    problemOf('Horses whose Prestige ranks could not be judged', ranks.failed),
    await laurelGoldProblem(input),
    await noticesProblem(input),
  ].filter(Boolean);
  if (problems.length > 0) {
    throw new Error(problems.join('; '));
  }
  return ranks;
}

export default Object.freeze({
  jobName: 'prestigeRankCatchUp',
  schedule: '25 5 * * *',
  applyLock: true,
  run: runPrestigeRankCatchUp,
});
