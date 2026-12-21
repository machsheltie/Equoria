/**
 * outgoingNoShowEffect.test.mjs (Equoria-wmriz)
 *
 * Owner ruling Q-DESK-600 A (2026-12-11): Outgoing has a staff effect and nothing in
 * shows; Q-DESK-679 A (2026-12-14) makes that effect the new-staff familiarity start
 * (backend/__tests__/outgoingTrait.integration.test.mjs). So an active Outgoing adds
 * exactly 0 to a ridden show, a Parade and a Conformation Show: the score, the
 * breakdown and the number of rolls are the same with and without it.
 */

import { describe, it, expect } from '@jest/globals';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { scoreShowEntries } from '../services/competitionScoring.mjs';
import { competitionDisciplines } from '../rules/disciplineRules.mjs';
import { calculateConformationShowScore } from '../services/conformationShowScoring.mjs';
import { conformationEntryInputs } from './helpers/conformationEntryInputs.mjs';

const flat = v => ({
  speed: v,
  stamina: v,
  agility: v,
  balance: v,
  precision: v,
  intelligence: v,
  boldness: v,
  flexibility: v,
  obedience: v,
  focus: v,
});

const none = { positive: [], negative: [], hidden: [], dormant: [] };
const active = { positive: ['outgoing'], negative: [], hidden: [], dormant: [] };
const hidden = { positive: [], negative: [], hidden: ['outgoing'], dormant: [] };

function scoreOne(discipline, epigeneticModifiers, showType) {
  const rngCalls = { count: 0 };
  const [result] = scoreShowEntries({
    show: { id: 0, discipline, ...(showType === undefined ? {} : { showType }) },
    entries: [
      {
        horseId: 1,
        horse: {
          id: 1,
          name: 'TestFixture-outgoing',
          temperament: 'Calm',
          epigeneticModifiers,
          ...careForHealth('Good'),
          lastFedDate: new Date(),
          ...flat(100),
        },
      },
    ],
    assignmentByHorseId: new Map(),
    rng: () => {
      rngCalls.count += 1;
      return 0.4;
    },
  });
  return { score: result.score, breakdown: result.breakdown, rolls: rngCalls.count };
}

describe('Outgoing adds 0 to every show', () => {
  it.each(competitionDisciplines)('%s: ridden, parade and conformation score the same with it', discipline => {
    for (const showType of [undefined, 'ridden', 'parade', 'conformation']) {
      const plain = scoreOne(discipline, none, showType);
      expect(plain.score).toBeGreaterThan(0);
      expect(scoreOne(discipline, active, showType)).toEqual(plain);
      expect(scoreOne(discipline, hidden, showType)).toEqual(plain);
    }
  });

  it('a conformation score is the same with and without an active Outgoing', () => {
    const horse = modifiers => ({
      id: 1,
      name: 'TestFixture-outgoing-conf',
      temperament: 'Bold',
      bondScore: 60,
      conformationScores: {
        head: 70,
        neck: 70,
        shoulders: 70,
        back: 70,
        legs: 70,
        hooves: 70,
        topline: 70,
        hindquarters: 70,
      },
      epigeneticModifiers: modifiers,
    });
    const items = [{ kind: 'temperament', value: 'Bold', sign: 'positive', revealed: false }];
    const score = h => calculateConformationShowScore(conformationEntryInputs(h, items));
    const plain = score(horse(none));
    expect(plain.finalScore).toBeGreaterThan(0);
    expect(score(horse(active))).toEqual(plain);
  });
});
