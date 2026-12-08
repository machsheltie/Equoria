/**
 * Behaviour of scripts/doctrine-checks/check-trait-effect-parity.mjs (Equoria-suky9): every
 * trait effect is an approved roster trait's effect with a live production consumer, applied
 * in one place, proven by an integration test.
 *
 * The inputs are loaded from the real repository (the real matrix, roster, reveal settings
 * and backend source); each case plants one violation in an in-memory copy (never in tracked
 * source) and proves the check reports it. The real tree, and the CLI on it, pass.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from '@jest/globals';
import {
  loadParityInputs,
  traitEffectParityProblems,
} from '../../scripts/doctrine-checks/check-trait-effect-parity.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const checkPath = path.join(repoRoot, 'scripts', 'doctrine-checks', 'check-trait-effect-parity.mjs');

/** A deep copy of plain data (the matrix, settings). */
const copy = value => JSON.parse(JSON.stringify(value));

let real;
beforeAll(async () => {
  real = await loadParityInputs(repoRoot);
}, 30000);

/** A writable copy of the real inputs, with `change` applied. */
function planted(change) {
  const input = {
    ...real,
    matrix: copy(real.matrix),
    shared: copy(real.shared),
    revealSettings: copy(real.revealSettings),
    files: new Map(real.files),
  };
  change(input);
  return traitEffectParityProblems(input);
}

const expectProblem = (problems, pattern) =>
  expect(problems.filter(problem => pattern.test(problem))).not.toHaveLength(0);

describe('the real repository', () => {
  it('has no trait effect parity problem', () => {
    expect(traitEffectParityProblems(real)).toEqual([]);
  });

  it('covers all twenty roster traits, and every described trait has a live effect', () => {
    expect(Object.keys(real.matrix)).toEqual(real.rosterIds);
    expect(real.rosterIds).toHaveLength(20);
    for (const trait of real.describedTraits) {
      expect([trait, real.matrix[trait].status]).toEqual([trait, 'active']);
    }
  });

  it('the CLI exits 0 on it', () => {
    const run = spawnSync(process.execPath, [checkPath], { cwd: repoRoot, encoding: 'utf8' });
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
  });
});

describe('a planted violation is reported', () => {
  it('T1: an effect row for a name off the roster', () => {
    const problems = planted(input => {
      input.matrix.social = copy(input.matrix.playful);
    });
    expectProblem(problems, /^T1 effect row for "social"/);
  });

  it('T1: a roster trait with no row', () => {
    const problems = planted(input => {
      delete input.matrix.heart;
    });
    expectProblem(problems, /^T1 roster trait "heart" has no row/);
  });

  it('T2: a trait with a player description but no live effect', () => {
    const problems = planted(input => {
      input.matrix.fragile = { status: 'informational', reason: 'planted', effects: [] };
    });
    expectProblem(problems, /^T2 "fragile" has a player description but no live effect/);
  });

  it('T3: an effect applied in two places', () => {
    const problems = planted(input => {
      const effect = input.matrix.biddable.effects[0];
      effect.appliedBy = [...effect.appliedBy, 'backend/modules/competition/rules/disciplineConfig.mjs'];
    });
    expectProblem(problems, /^T3 biddable\.biddableWillingShowBonus: appliedBy must name exactly one file/);
  });

  it('T4: a consumer function that does not exist', () => {
    const problems = planted(input => {
      input.matrix.brave.effects[0].consumer.fn = 'braveGhostPercent';
    });
    expectProblem(problems, /^T4 brave\.braveBoldShowBonus: .* does not define braveGhostPercent/);
  });

  it('T5: an active-trait effect whose consumer never reads the active gate', () => {
    const problems = planted(input => {
      const rel = input.matrix.biddable.effects[0].consumer.file;
      input.files.set(rel, input.files.get(rel).replace(/isTraitActive\(/g, 'someOtherCheck('));
    });
    expectProblem(problems, /^T5 biddable\.biddableWillingShowBonus/);
  });

  it('T6: a second production caller would apply the modifier twice', () => {
    const problems = planted(input => {
      input.files.set(
        'backend/modules/planted/doubleBrave.mjs',
        "import { bravePercent } from '../competition/index.mjs';\nexport const again = o => bravePercent(o);\n",
      );
    });
    expectProblem(
      problems,
      /^T6 brave\.braveBoldShowBonus: backend\/modules\/planted\/doubleBrave\.mjs calls bravePercent/,
    );
  });

  it('T6: a declared boundary that never calls the consumer is not live', () => {
    const problems = planted(input => {
      input.matrix.competitive.effects[0].appliedBy = ['backend/modules/competition/rules/disciplineConfig.mjs'];
    });
    expectProblem(
      problems,
      /^T6 competitive\.competitiveRiderShowBonus: .*disciplineConfig\.mjs is declared but never calls/,
    );
  });

  it('T7: a listed test that does not exist', () => {
    const problems = planted(input => {
      input.matrix.playful.effects[0].tests = ['backend/__tests__/plantedMissing.integration.test.mjs'];
    });
    expectProblem(problems, /^T7 playful\.playfulEnrichmentFamiliarity: test .* does not exist/);
  });

  it('T8: an effect gate for a name off the roster (a ghost trait)', () => {
    const problems = planted(input => {
      input.files.set(
        'backend/modules/planted/ghostTrait.mjs',
        "export const calm = activeTraits => (activeTraits.has('showCalm') ? 1 : 0);\n",
      );
    });
    expectProblem(problems, /^T8 backend\/modules\/planted\/ghostTrait\.mjs gives an effect to "showCalm"/);
  });

  it('T8: a roster trait gated in a file the matrix does not register', () => {
    const problems = planted(input => {
      input.files.set(
        'backend/modules/planted/unregisteredHeart.mjs',
        "import { isTraitActive } from '../traits/index.mjs';\nexport const lucky = m => (isTraitActive(m, 'heart') ? 2 : 0);\n",
      );
    });
    expectProblem(problems, /^T8 backend\/modules\/planted\/unregisteredHeart\.mjs gives "heart" an effect/);
  });

  it('T8: a discipline list advertising a trait no show rule applies there', () => {
    const problems = planted(input => {
      input.files.set(
        'backend/modules/planted/advertised.mjs',
        "import { activeTraitKeys } from '../traits/index.mjs';\nexport const traitsOf = m => activeTraitKeys(m);\nexport const racing = { beneficial: ['focused', 'crowdReady'], detrimental: [] };\n",
      );
    });
    expectProblem(problems, /^T8 backend\/modules\/planted\/advertised\.mjs gives "focused" an effect/);
    expectProblem(problems, /^T8 backend\/modules\/planted\/advertised\.mjs gives an effect to "crowdReady"/);
  });

  it('T9: a reveal setting that names a trait off the roster', () => {
    const problems = planted(input => {
      input.revealSettings.curiousBoost.trait = 'legendaryBloodline';
    });
    expectProblem(problems, /^T9 reveal setting curiousBoost names "legendaryBloodline"/);
  });

  it('ignores words that are not traits outside trait-effect files', () => {
    const problems = planted(input => {
      input.files.set(
        'backend/modules/planted/groomSynergy.mjs',
        "export const calm = { beneficial: ['gentle', 'patient'], detrimental: ['energetic'] };\nexport const gene = { trait: 'frostyRoan' };\n",
      );
    });
    expect(problems).toEqual([]);
  });
});
