/**
 * Who wins a club team event (Equoria-t6jpd.1; Q-DESK-1018, 1070, 1071, 1073): the Jousting
 * knockout, the Chariot Racing relay, the order of the three teammates and how they share.
 *
 * Pure: every horse is scored before it gets here and keeps that one score all night. Anything
 * level is decided by rankScoredEntries, the luck re-roll that every show uses.
 */

import { rankScoredEntries } from './competitionScoring.mjs';

/**
 * @typedef {{ horseId: number, userId: string, teamPart: string, score: number }} TeamMember
 * @typedef {{ teamId: number, members: TeamMember[] }} Team
 */

/**
 * Rank the full teams of one event. The luck source is read in this order: the draw, the
 * matches as ridden, level teams, then level teammates from the winning team down.
 *
 * @param {ReturnType<typeof import('../../../constants/teamEvents.mjs').teamEventOf>} event
 * @param {Team[]} teams - full teams only, in any order
 * @param {() => number} [rng] - the luck source, a number in [0, 1)
 * @returns {{ ranking: Array<object>, run: object }} `ranking`: one row per horse, best team
 *   first, with `horseId, userId, teamId, teamPart, teamRank, score, placement`; teammates share
 *   a placement and `teamRank` 1 is the team's best horse. `run`: the plain-JSON story of the
 *   night: `draw`, `freePasses`, `matches` and `rolls`, where a roll of `tie: 'teams'` names a
 *   `teamId`, and one of `tie: 'part'` or `tie: 'teammates'` a `horseId`.
 * @throws {Error} when a team does not have exactly the event's three parts, a horse has no
 *   whole score, or a team or horse is there twice
 */
export function rankTeamEvent(event, teams, rng = Math.random) {
  refuseBrokenTeams(event, teams);
  const run = { draw: [], freePasses: [], matches: [], rolls: [] };
  const placed =
    event.format === 'knockout'
      ? rideKnockout(event, teams, rng, run)
      : rankByTotal(teams, rng, run);
  const ranking = placed.flatMap((team, i) =>
    rankTeammates(team, rng, run).map(({ horseId, userId, teamPart, score }, j) => ({
      horseId,
      userId,
      teamId: team.teamId,
      teamPart,
      teamRank: j + 1,
      score,
      placement: i + 1,
    })),
  );
  return { ranking, run };
}

/**
 * One teammate's share of what the team won (Q-DESK-1073). What does not divide by three goes
 * to the best horse's player first, then the second's, so nothing is lost.
 *
 * @param {number} amount - the team's coins or player experience
 * @param {number} teamRank - 1, 2 or 3
 * @returns {number}
 */
export function shareInThirds(amount, teamRank) {
  if (!Number.isInteger(amount) || amount < 0) {
    throw new Error(`Cannot share ${amount}: not a whole number of 0 or more`);
  }
  if (![1, 2, 3].includes(teamRank)) {
    throw new Error(`No teammate has the rank ${teamRank}`);
  }
  return Math.floor(amount / 3) + (amount % 3 >= teamRank ? 1 : 0);
}

/** The database accepts any part on any team, so a wrong team is stopped here, before the draw. */
function refuseBrokenTeams(event, teams) {
  const teamIds = new Set();
  const horseIds = new Set();
  for (const { teamId, members } of teams) {
    if (teamIds.has(teamId)) {
      throw new Error(`Team ${teamId} is in the event twice`);
    }
    teamIds.add(teamId);
    const ridden = new Set(members.map(m => m.teamPart));
    if (members.length !== event.parts.length || !event.parts.every(part => ridden.has(part.key))) {
      throw new Error(
        `Team ${teamId} does not have exactly the three parts of ${event.discipline}`,
      );
    }
    for (const { horseId, score } of members) {
      if (horseIds.has(horseId)) {
        throw new Error(`Horse ${horseId} is in the event twice`);
      }
      horseIds.add(horseId);
      if (!Number.isInteger(score)) {
        throw new Error(`Horse ${horseId} has no whole score`);
      }
    }
  }
}

/**
 * Jousting: two teams at a time, the winner goes on. The first teams drawn skip round one when
 * the number is uneven for a knockout, and meet each other first in round two. The two beaten
 * semi-finalists ride for third place. Teams beaten earlier are placed by how far they got, then
 * by total.
 */
function rideKnockout(event, teams, rng, run) {
  if (teams.length < 2) {
    return teams;
  }
  const drawn = drawTeams(teams, rng);
  const freePasses = drawn.slice(0, 2 ** Math.ceil(Math.log2(drawn.length)) - drawn.length);
  run.draw = drawn.map(t => t.teamId);
  run.freePasses = freePasses.map(t => t.teamId);

  const ride = (pair, round, forThirdPlace = false) =>
    rideMatch(event, pair, { round, forThirdPlace }, rng, run);
  const beatenByRound = [];
  let waiting = freePasses;
  let riding = drawn.slice(freePasses.length);
  let round = 1;
  while (waiting.length + riding.length > 2) {
    const results = [];
    for (let i = 0; i < riding.length; i += 2) {
      results.push(ride([riding[i], riding[i + 1]], round));
    }
    beatenByRound.unshift(results.map(([, loser]) => loser));
    riding = [...waiting, ...results.map(([winner]) => winner)];
    waiting = [];
    round += 1;
  }

  // Three teams have one semi-final, so its loser is third without a match; two have none.
  const [semiFinalists = [], ...beatenEarlier] = beatenByRound;
  const thirdAndFourth =
    semiFinalists.length === 2 ? ride(semiFinalists, round, true) : semiFinalists;
  const finalists = ride(riding, round);
  return [
    ...finalists,
    ...thirdAndFourth,
    ...beatenEarlier.flatMap(beaten => rankByTotal(beaten, rng, run)),
  ];
}

/** A fair shuffle (Fisher-Yates) from teamId order, so the order the teams were read in is nothing. */
function drawTeams(teams, rng) {
  const drawn = [...teams].sort((a, b) => a.teamId - b.teamId);
  for (let i = drawn.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [drawn[i], drawn[j]] = [drawn[j], drawn[i]];
  }
  return drawn;
}

/** One match: part against part, and two of three win it. Returns [winner, loser]. */
function rideMatch(event, pair, { round, forThirdPlace }, rng, run) {
  const matchNumber = run.matches.length + 1;
  const parts = event.parts.map(({ key: part }) => {
    const opponents = pair.map(team => {
      const { horseId, score } = team.members.find(m => m.teamPart === part);
      return { entry: { horseId }, score, teamId: team.teamId };
    });
    const [best] = rankScoredEntries(opponents, rng, roll =>
      run.rolls.push({ tie: 'part', matchNumber, part, ...roll }),
    );
    return { part, winnerTeamId: best.teamId };
  });
  const [first, second] = pair;
  const firstWins = parts.filter(p => p.winnerTeamId === first.teamId).length >= 2;
  const [winner, loser] = firstWins ? [first, second] : [second, first];
  run.matches.push({
    matchNumber,
    round,
    forThirdPlace,
    teamIds: pair.map(t => t.teamId),
    parts,
    winnerTeamId: winner.teamId,
  });
  return [winner, loser];
}

/** The best total first. rankScoredEntries calls whatever it ranks a horse; here it is a team. */
function rankByTotal(teams, rng, run) {
  const totals = teams.map(team => ({
    entry: { horseId: team.teamId },
    score: team.members.reduce((sum, m) => sum + m.score, 0),
    team,
  }));
  return rankScoredEntries(totals, rng, ({ horseId: teamId, round, roll }) =>
    run.rolls.push({ tie: 'teams', teamId, round, roll }),
  ).map(({ team }) => team);
}

/** The teammates, best score first: the one order behind the odd shares and the winner's piece. */
function rankTeammates(team, rng, run) {
  const scored = team.members.map(member => ({ entry: member, score: member.score }));
  return rankScoredEntries(scored, rng, roll => run.rolls.push({ tie: 'teammates', ...roll })).map(
    ({ entry }) => entry,
  );
}
