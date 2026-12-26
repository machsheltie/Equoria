/**
 * How a club team event is decided (Equoria-t6jpd.1; owner rulings Q-DESK-1018, 1020 and
 * 1070 to 1073; ties re-roll luck, 2026-10-22). Pure: a scripted luck source, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { teamEventOf } from '../../../constants/teamEvents.mjs';
import { rankTeamEvent, shareInThirds } from '../services/teamEventRanking.mjs';

const jousting = teamEventOf('Jousting');
const chariotRacing = teamEventOf('Chariot Racing');

/** A luck source that answers `values` in order and fails loudly when it runs out. */
function scripted(values) {
  const queue = [...values];
  const rng = () => {
    if (queue.length === 0) {
      throw new Error('rng called more often than the test scripted');
    }
    return queue.shift();
  };
  rng.remaining = () => queue.length;
  return rng;
}

/** The luck that rolls exactly `roll` (1 to 10). */
const luck = roll => (roll - 0.5) / 10;

/** The luck of a draw that leaves `count` teams in teamId order. */
const drawInIdOrder = count => Array(Math.max(0, count - 1)).fill(0.999);

/** A team whose three horses have these scores, in the event's part order. */
const team = (event, teamId, scores, horseIds = [1, 2, 3].map(n => teamId * 100 + n)) => ({
  teamId,
  members: event.parts.map((part, i) => ({
    horseId: horseIds[i],
    userId: `player-${horseIds[i]}`,
    teamPart: part.key,
    score: scores[i],
  })),
});
const jouster = (teamId, scores, horseIds) => team(jousting, teamId, scores, horseIds);
const charioteer = (teamId, scores, horseIds) => team(chariotRacing, teamId, scores, horseIds);

/** Jousting teams 1, 2, 3... of these strengths: the stronger team wins every part. */
const jousters = strengths => strengths.map((s, i) => jouster(i + 1, [s * 10 + 3, s * 10 + 2, s * 10 + 1]));

/** The team ids, best placing first; every teammate must carry the team's placing. */
function placings(ranking) {
  const byTeam = new Map();
  for (const row of ranking) {
    byTeam.set(row.teamId, [...(byTeam.get(row.teamId) ?? []), row.placement]);
  }
  const placed = [...byTeam].map(([teamId, given]) => {
    expect(given).toEqual([given[0], given[0], given[0]]);
    return [teamId, given[0]];
  });
  placed.sort((a, b) => a[1] - b[1]);
  expect(placed.map(([, placement]) => placement)).toEqual(placed.map((_, i) => i + 1));
  return placed.map(([teamId]) => teamId);
}

const pairings = run => run.matches.map(match => match.teamIds);

describe('Jousting: the draw (Equoria-t6jpd.1)', () => {
  it('can draw three teams in each of the six orders, each as likely as the others', () => {
    const orders = [];
    for (const first of [0.1, 0.5, 0.9]) {
      for (const second of [0.25, 0.75]) {
        const rng = scripted([first, second]);
        orders.push(rankTeamEvent(jousting, jousters([1, 2, 3]), rng).run.draw.join());
        expect(rng.remaining()).toBe(0);
      }
    }
    expect(orders.sort()).toEqual(['1,2,3', '1,3,2', '2,1,3', '2,3,1', '3,1,2', '3,2,1']);
  });

  it('does not depend on the order the teams were read in', () => {
    const teams = jousters([3, 5, 1, 4, 2]);
    const values = [0.3, 0.8, 0.1, 0.6];
    const read = rankTeamEvent(jousting, teams, scripted(values));
    const readBackwards = rankTeamEvent(jousting, [...teams].reverse(), scripted(values));
    expect(readBackwards).toEqual(read);
  });

  it.each([
    [2, [], [[1, 2]]],
    [3, [1], [[2, 3]]],
    [
      4,
      [],
      [
        [1, 2],
        [3, 4],
      ],
    ],
    [5, [1, 2, 3], [[4, 5]]],
    [
      6,
      [1, 2],
      [
        [3, 4],
        [5, 6],
      ],
    ],
    [
      7,
      [1],
      [
        [2, 3],
        [4, 5],
        [6, 7],
      ],
    ],
    [
      8,
      [],
      [
        [1, 2],
        [3, 4],
        [5, 6],
        [7, 8],
      ],
    ],
    [9, [1, 2, 3, 4, 5, 6, 7], [[8, 9]]],
  ])('%i teams: the first drawn skip round one, the rest meet in draw order', (count, passes, roundOne) => {
    const strengths = Array.from({ length: count }, (_, i) => i + 1);
    const { run, ranking } = rankTeamEvent(jousting, jousters(strengths), scripted(drawInIdOrder(count)));
    expect(run.freePasses).toEqual(passes);
    expect(run.matches.filter(match => match.round === 1).map(match => match.teamIds)).toEqual(roundOne);
    expect(placings(ranking)).toHaveLength(count);
  });

  it('places a lone team first with nothing drawn or ridden', () => {
    const { ranking, run } = rankTeamEvent(jousting, jousters([4]), scripted([]));
    expect(placings(ranking)).toEqual([1]);
    expect(run).toEqual({ draw: [], freePasses: [], matches: [], rolls: [] });
  });

  it.each([jousting, chariotRacing])('has nothing to rank with no teams', event => {
    expect(rankTeamEvent(event, [], scripted([]))).toEqual({
      ranking: [],
      run: { draw: [], freePasses: [], matches: [], rolls: [] },
    });
  });
});

describe('Jousting: the knockout (Equoria-t6jpd.1)', () => {
  it('three teams: the one beaten team is third, with no match for third place', () => {
    const { ranking, run } = rankTeamEvent(jousting, jousters([1, 3, 2]), scripted(drawInIdOrder(3)));
    expect(placings(ranking)).toEqual([2, 1, 3]);
    expect(pairings(run)).toEqual([
      [2, 3],
      [1, 2],
    ]);
    expect(run.matches.some(match => match.forThirdPlace)).toBe(false);
  });

  it('five teams: the free passes meet first, then the winner; the beaten semi-finalists ride for third', () => {
    const { ranking, run } = rankTeamEvent(jousting, jousters([1, 5, 3, 2, 4]), scripted(drawInIdOrder(5)));
    expect(run.matches.map(m => [m.matchNumber, m.round, m.forThirdPlace, m.teamIds, m.winnerTeamId])).toEqual([
      [1, 1, false, [4, 5], 5],
      [2, 2, false, [1, 2], 2],
      [3, 2, false, [3, 5], 5],
      [4, 3, true, [1, 3], 3],
      [5, 3, false, [2, 5], 2],
    ]);
    // Team 4 has a better total than team 1, but team 1 got further.
    expect(placings(ranking)).toEqual([2, 5, 3, 1, 4]);
  });

  it('six teams: those beaten in one round are placed by their totals', () => {
    const { ranking, run } = rankTeamEvent(jousting, jousters([1, 2, 6, 5, 3, 4]), scripted(drawInIdOrder(6)));
    expect(pairings(run)).toEqual([
      [3, 4],
      [5, 6],
      [1, 2],
      [3, 6],
      [1, 6],
      [2, 3],
    ]);
    expect(placings(ranking)).toEqual([3, 2, 6, 1, 4, 5]);
  });

  it('nine teams: a later round places higher than an earlier one', () => {
    const strengths = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    const { ranking } = rankTeamEvent(jousting, jousters(strengths), scripted(drawInIdOrder(9)));
    // Quarter-finals 1-2, 3-4, 5-6, 7-9; semi-finals 2-4, 6-9; third 2-6; final 4-9.
    expect(placings(ranking)).toEqual([9, 4, 6, 2, 7, 5, 3, 1, 8]);
  });

  it('two parts of three win, even with the lower total', () => {
    const teams = [jouster(1, [60, 59, 1]), jouster(2, [50, 49, 100])];
    const { ranking, run } = rankTeamEvent(jousting, teams, scripted(drawInIdOrder(2)));
    expect(placings(ranking)).toEqual([1, 2]);
    expect(run.matches[0]).toEqual({
      matchNumber: 1,
      round: 1,
      forThirdPlace: false,
      teamIds: [1, 2],
      parts: [
        { part: 'charge', winnerTeamId: 1 },
        { part: 'ring', winnerTeamId: 1 },
        { part: 'turn', winnerTeamId: 2 },
      ],
      winnerTeamId: 1,
    });
  });

  it('matches horses by their part, whatever order a team lists them in', () => {
    const [first, second] = [jouster(1, [60, 59, 1]), jouster(2, [50, 49, 100])];
    second.members.reverse();
    const { ranking } = rankTeamEvent(jousting, [first, second], scripted(drawInIdOrder(2)));
    expect(placings(ranking)).toEqual([1, 2]);
  });

  it('third place is ridden part against part too: the lower total can take it', () => {
    const teams = [
      jouster(1, [60, 59, 1]),
      jouster(2, [90, 89, 88]),
      jouster(3, [50, 49, 80]),
      jouster(4, [95, 94, 93]),
    ];
    const { ranking } = rankTeamEvent(jousting, teams, scripted(drawInIdOrder(4)));
    expect(placings(ranking)).toEqual([4, 2, 1, 3]);
  });
});

describe('Jousting: luck decides what is level (Equoria-t6jpd.1)', () => {
  it('a drawn part rolls until one horse is higher, and every roll is kept', () => {
    const teams = [jouster(1, [60, 40, 20]), jouster(2, [50, 45, 20])];
    const rng = scripted([...drawInIdOrder(2), luck(6), luck(6), luck(3), luck(9)]);
    const { ranking, run } = rankTeamEvent(jousting, teams, rng);
    expect(placings(ranking)).toEqual([2, 1]);
    const drawn = { tie: 'part', matchNumber: 1, part: 'turn' };
    expect(run.rolls).toEqual([
      { ...drawn, horseId: 103, round: 1, roll: 6 },
      { ...drawn, horseId: 203, round: 1, roll: 6 },
      { ...drawn, horseId: 103, round: 2, roll: 3 },
      { ...drawn, horseId: 203, round: 2, roll: 9 },
    ]);
    expect(rng.remaining()).toBe(0);
  });

  it('two teams beaten in one round on level totals are ordered by a roll, which is kept', () => {
    const teams = jousters([1, 2, 6, 3, 3, 4]);
    const rng = scripted([...drawInIdOrder(6), luck(2), luck(8)]);
    const { ranking, run } = rankTeamEvent(jousting, teams, rng);
    expect(placings(ranking)).toEqual([3, 2, 6, 1, 5, 4]);
    expect(run.rolls).toEqual([
      { tie: 'teams', teamId: 4, round: 1, roll: 2 },
      { tie: 'teams', teamId: 5, round: 1, roll: 8 },
    ]);
    expect(rng.remaining()).toBe(0);
  });
});

describe('Chariot Racing: the relay (Equoria-t6jpd.1)', () => {
  it('adds the three laps, and the highest total wins without any roll or draw', () => {
    const teams = [charioteer(1, [90, 10, 20]), charioteer(2, [40, 50, 60]), charioteer(3, [41, 43, 45])];
    const { ranking, run } = rankTeamEvent(chariotRacing, teams, scripted([]));
    expect(placings(ranking)).toEqual([2, 3, 1]);
    expect(run).toEqual({ draw: [], freePasses: [], matches: [], rolls: [] });
  });

  it('level totals roll luck again, for first and for third', () => {
    const teams = [
      charioteer(1, [50, 40, 30]),
      charioteer(2, [70, 60, 50]),
      charioteer(3, [31, 40, 49]),
      charioteer(4, [59, 60, 61]),
    ];
    const rng = scripted([luck(3), luck(7), luck(9), luck(1)]);
    const { ranking, run } = rankTeamEvent(chariotRacing, teams, rng);
    expect(placings(ranking)).toEqual([4, 2, 1, 3]);
    expect(run.rolls.map(({ tie, teamId, roll }) => [tie, teamId, roll])).toEqual([
      ['teams', 2, 3],
      ['teams', 4, 7],
      ['teams', 1, 9],
      ['teams', 3, 1],
    ]);
    expect(rng.remaining()).toBe(0);
  });
});

describe('the saved ranking and run (Equoria-t6jpd.1)', () => {
  it("gives each horse one row: its own score, its team's placing and its rank in the team", () => {
    const teams = [charioteer(1, [10, 30, 20]), charioteer(2, [40, 50, 60])];
    const { ranking } = rankTeamEvent(chariotRacing, teams, scripted([]));
    const row = (teamId, n, teamPart, teamRank, score, placement) => ({
      horseId: teamId * 100 + n,
      userId: `player-${teamId * 100 + n}`,
      teamId,
      teamPart,
      teamRank,
      score,
      placement,
    });
    expect(ranking).toEqual([
      row(2, 3, 'lastLap', 1, 60, 1),
      row(2, 2, 'turningPosts', 2, 50, 1),
      row(2, 1, 'firstLap', 3, 40, 1),
      row(1, 2, 'turningPosts', 1, 30, 2),
      row(1, 3, 'lastLap', 2, 20, 2),
      row(1, 1, 'firstLap', 3, 10, 2),
    ]);
  });

  it('names the team in a team roll and the horse in a teammate roll, also when both are number 12', () => {
    const teams = [charioteer(12, [30, 20, 10], [21, 22, 23]), charioteer(13, [25, 25, 10], [12, 14, 15])];
    const rng = scripted([luck(8), luck(4), luck(2), luck(5)]);
    const { ranking, run } = rankTeamEvent(chariotRacing, teams, rng);
    expect(run.rolls).toEqual([
      { tie: 'teams', teamId: 12, round: 1, roll: 8 },
      { tie: 'teams', teamId: 13, round: 1, roll: 4 },
      { tie: 'teammates', horseId: 12, round: 1, roll: 2 },
      { tie: 'teammates', horseId: 14, round: 1, roll: 5 },
    ]);
    expect(placings(ranking)).toEqual([12, 13]);
    expect(ranking.filter(r => r.teamId === 13).map(r => [r.horseId, r.teamRank])).toEqual([
      [14, 1],
      [12, 2],
      [15, 3],
    ]);
  });

  it('survives being saved as JSON, rolls included', () => {
    const teams = [jouster(1, [60, 40, 20]), jouster(2, [50, 45, 20]), jouster(3, [5, 4, 3])];
    const { run, ranking } = rankTeamEvent(jousting, teams, scripted([...drawInIdOrder(3), luck(2), luck(9)]));
    expect(run.draw).toEqual([1, 2, 3]);
    expect(run.matches).toHaveLength(2);
    expect(run.rolls).toHaveLength(2);
    expect(JSON.parse(JSON.stringify({ run, ranking }))).toEqual({ run, ranking });
  });

  it('leaves the teams it was given as they were', () => {
    const teams = jousters([2, 3, 1]);
    const before = JSON.parse(JSON.stringify(teams));
    rankTeamEvent(jousting, teams, scripted([0.1, 0.2]));
    expect(teams).toEqual(before);
  });
});

describe('teams that cannot be ranked are refused before the draw (Equoria-t6jpd.1)', () => {
  const good = jouster(1, [60, 50, 40]);
  const withMembers = change => {
    const other = jouster(2, [30, 20, 10]);
    return { ...other, members: change(other.members) };
  };
  const threeParts = 'Team 2 does not have exactly the three parts of Jousting';

  it.each([
    ['a lap in place of a part', withMembers(m => [m[0], m[1], { ...m[2], teamPart: 'firstLap' }]), threeParts],
    ['two horses', withMembers(m => m.slice(0, 2)), threeParts],
    ['one part twice', withMembers(m => [m[0], m[1], { ...m[2], teamPart: 'ring' }]), threeParts],
    ['a fourth horse', withMembers(m => [...m, { ...m[2], horseId: 999 }]), threeParts],
    [
      'a horse without a score',
      withMembers(m => [m[0], m[1], { ...m[2], score: undefined }]),
      'Horse 203 has no whole score',
    ],
    [
      'a horse of another team',
      withMembers(m => [m[0], m[1], { ...m[2], horseId: 101 }]),
      'Horse 101 is in the event twice',
    ],
    ['the number of another team', { ...withMembers(m => m), teamId: 1 }, 'Team 1 is in the event twice'],
  ])('a team with %s', (_, bad, message) => {
    expect(() => rankTeamEvent(jousting, [good, bad], scripted([]))).toThrow(message);
  });
});

describe('shareInThirds (Equoria-t6jpd.1, Q-DESK-1073)', () => {
  it.each([
    [20, [7, 7, 6]],
    [15, [5, 5, 5]],
    [10, [4, 3, 3]],
    [100, [34, 33, 33]],
    [1500, [500, 500, 500]],
    [900, [300, 300, 300]],
    [600, [200, 200, 200]],
    [0, [0, 0, 0]],
  ])('shares %i as %p, and nothing is lost', (amount, shares) => {
    expect([1, 2, 3].map(teamRank => shareInThirds(amount, teamRank))).toEqual(shares);
    expect(shares.reduce((sum, share) => sum + share, 0)).toBe(amount);
  });

  it.each([-3, 1.5, NaN, '30', null, undefined])('refuses to share %p', amount => {
    expect(() => shareInThirds(amount, 1)).toThrow('whole number');
  });

  it.each([0, 4, 1.5, '1', undefined])('refuses the rank %p', teamRank => {
    expect(() => shareInThirds(30, teamRank)).toThrow('rank');
  });
});
