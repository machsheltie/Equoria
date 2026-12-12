/**
 * Behaviour of scripts/doctrine-checks/check-trait-effect-parity.mjs (Equoria-suky9): every
 * trait effect is an approved roster trait's effect with a live production consumer, applied
 * in one place, proven by an integration test.
 *
 * The inputs are loaded from the real repository (the real matrix, roster, reveal settings
 * and backend source); each case plants one violation in an in-memory copy (never in tracked
 * source) and proves the check reports it. The real tree, and the CLI on it, pass.
 * Plants into live files (competitionScoring.mjs, braveAffinity.mjs, disciplineConfig.mjs)
 * use the exact live shape, so a check that only knows a simpler shape fails here.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from '@jest/globals';
import {
  loadParityInputs,
  traitEffectParityProblems,
  unresolvedAdvertisementAllowlist,
} from '../../scripts/doctrine-checks/check-trait-effect-parity.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const checkPath = path.join(repoRoot, 'scripts', 'doctrine-checks', 'check-trait-effect-parity.mjs');

/** A deep copy of plain data (the matrix, settings). */
const copy = value => JSON.parse(JSON.stringify(value));

let real;
beforeAll(async () => {
  real = await loadParityInputs(repoRoot);
}, 30000);

/** A writable copy of the real inputs, with `change` applied (and `extra` laid over them). */
function planted(change, extra = {}) {
  const input = {
    ...real,
    matrix: copy(real.matrix),
    shared: copy(real.shared),
    revealSettings: copy(real.revealSettings),
    files: new Map(real.files),
  };
  change(input);
  return traitEffectParityProblems({ ...input, ...extra });
}

const discConfigPath = 'backend/modules/competition/rules/disciplineConfig.mjs';

/**
 * disciplineConfig.mjs as it stood when its lists were written as names (Brave only, before
 * owner ruling Q-DESK-599 made them come from the scorer's rules). The live file is now one
 * opaque, allowlisted call, so the plants that prove the check resolves a written list (a
 * ternary, a pushed const, a spread) start from this shape, which has no unresolved list.
 * `noAllowlist` is its companion: with no unresolved list in play, no allowlist entry applies.
 */
const braveOnlyConfig = [
  "import { braveFavorsDiscipline, braveTraitKey } from './braveAffinity.mjs';",
  '',
  'export function getDisciplineConfig(discipline) {',
  '  return {',
  '    beneficial: braveFavorsDiscipline(discipline) ? [braveTraitKey] : [],',
  '    detrimental: [],',
  '    stats: [],',
  '  };',
  '}',
  '',
].join('\n');
const noAllowlist = { advertisementAllowlist: [] };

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

  it("T8: 'focused' re-planted into the discipline list's ternary", () => {
    const rel = discConfigPath;
    const problems = planted(input => {
      const text = braveOnlyConfig;
      const live = 'braveFavorsDiscipline(discipline) ? [braveTraitKey] : []';
      expect(text).toContain(live);
      input.files.set(rel, text.replace(live, "braveFavorsDiscipline(discipline) ? [braveTraitKey, 'focused'] : []"));
    }, noAllowlist);
    expectProblem(
      problems,
      /^T8 backend\/modules\/competition\/rules\/disciplineConfig\.mjs gives "focused" an effect/,
    );
  });

  it('T8: a ghost or unregistered trait advertised through a variable, a spread or a conditional array', () => {
    // Curious and Playful stand for unregistered traits (neither changes a show score): every show
    // scoring trait is registered for the discipline config now (Q-DESK-599, Equoria-i1t2k), so
    // none of them is a plant that must fail. Old plants: Excitable, then Heart and Skittish.
    const rel = discConfigPath;
    const problems = planted(input => {
      const text = braveOnlyConfig;
      input.files.set(
        rel,
        text
          .replace(
            'beneficial: braveFavorsDiscipline(discipline) ? [braveTraitKey] : []',
            'beneficial: braveFavorsDiscipline(discipline) ? [braveTraitKey, extraTrait] : []',
          )
          .replace('detrimental: []', "detrimental: [...showNerves, ...(discipline === 'Racing' && ['curious'])]")
          .concat("\nconst extraTrait = 'showCalm';\nconst showNerves = ['playful'];\n"),
      );
    }, noAllowlist);
    expectProblem(
      problems,
      /^T8 backend\/modules\/competition\/rules\/disciplineConfig\.mjs gives an effect to "showCalm"/,
    );
    expectProblem(
      problems,
      /^T8 backend\/modules\/competition\/rules\/disciplineConfig\.mjs gives "playful" an effect/,
    );
    expectProblem(
      problems,
      /^T8 backend\/modules\/competition\/rules\/disciplineConfig\.mjs gives "curious" an effect/,
    );
  });

  it('T8: a list const resolves through every same-named const in the file, not just the first', () => {
    const problems = planted(input => {
      input.files.set(
        'backend/modules/planted/shadowedAdvert.mjs',
        [
          'export function groomCalm() {',
          "  const picks = ['gentle'];",
          '  return picks;',
          '}',
          'export function racing() {',
          "  const picks = ['heart'];",
          '  return { beneficial: picks, detrimental: [] };',
          '}',
          '',
        ].join('\n'),
      );
    });
    expectProblem(problems, /^T8 backend\/modules\/planted\/shadowedAdvert\.mjs gives "heart" an effect/);
  });

  it('T8: an advertised list set by assignment or push is resolved too', () => {
    const problems = planted(input => {
      input.files.set(
        'backend/modules/planted/pushedAdvert.mjs',
        "export function advertise(config) {\n  config.beneficial = ['heart'];\n  config.detrimental.push('fragile');\n  return config;\n}\n",
      );
    });
    expectProblem(problems, /^T8 backend\/modules\/planted\/pushedAdvert\.mjs gives "heart" an effect/);
    expectProblem(problems, /^T8 backend\/modules\/planted\/pushedAdvert\.mjs gives "fragile" an effect/);
  });

  it('T8: an advertised list the check cannot resolve fails closed', () => {
    const problems = planted(input => {
      input.files.set(
        'backend/modules/planted/opaqueAdvert.mjs',
        "import { favoredTraits } from './elsewhere.mjs';\nexport const racing = d => ({ beneficial: favoredTraits(d), detrimental: [] });\n",
      );
    });
    expectProblem(
      problems,
      /^T8 backend\/modules\/planted\/opaqueAdvert\.mjs: a beneficial list cannot be resolved to trait names/,
    );
  });

  it('T8: the live discipline lists pass only through their named allowlist entries', () => {
    const without = planted(() => {}, noAllowlist);
    expectProblem(
      without,
      /^T8 backend\/modules\/competition\/rules\/disciplineConfig\.mjs: a beneficial list cannot be resolved .*showTraitLists\(discipline\)\.favored/,
    );
    expectProblem(
      without,
      /^T8 backend\/modules\/competition\/rules\/disciplineConfig\.mjs: a detrimental list cannot be resolved .*showTraitLists\(discipline\)\.penalized/,
    );
    expect(planted(() => {})).toEqual([]);
  });

  it('T8: another opaque list in the live discipline config is not covered by those entries', () => {
    const problems = planted(input => {
      const text = input.files.get(discConfigPath);
      expect(text).toContain('showTraitLists(discipline).favored');
      input.files.set(
        discConfigPath,
        text.replace('showTraitLists(discipline).favored', 'handPickedTraits(discipline)'),
      );
    });
    expectProblem(
      problems,
      /^T8 backend\/modules\/competition\/rules\/disciplineConfig\.mjs: a beneficial list cannot be resolved .*handPickedTraits\(discipline\)/,
    );
  });

  it('T8: an allowlist entry that matches no unresolved list is stale', () => {
    const problems = planted(() => {}, {
      advertisementAllowlist: [
        ...unresolvedAdvertisementAllowlist,
        { file: 'backend/modules/planted/gone.mjs', expression: 'oldList(d)', reason: 'was needed' },
      ],
    });
    expectProblem(problems, /^T8 unresolved-advertisement allowlist entry backend\/modules\/planted\/gone\.mjs/);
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

describe('a raw trait list read outside the gate is reported (T10)', () => {
  const scoring = 'backend/modules/competition/services/competitionScoring.mjs';

  it("Heart's check re-pointed at the raw list, in a file that uses the gate elsewhere", () => {
    const problems = planted(input => {
      const text = input.files.get(scoring);
      const live = "return isTraitActive(epigeneticModifiers, 'heart');";
      expect(text).toContain(live);
      expect(text).toContain('activeTraitKeys(');
      input.files.set(scoring, text.replace(live, "return epigeneticModifiers.positive.includes('heart');"));
    });
    expectProblem(
      problems,
      /^T10 backend\/modules\/competition\/services\/competitionScoring\.mjs:\d+ hasActiveHeart reads/,
    );
  });

  it('a Brave consumer reading the raw list while the file still calls the gate', () => {
    const rel = 'backend/modules/competition/rules/braveAffinity.mjs';
    const problems = planted(input => {
      const text = input.files.get(rel);
      const live = 'return isTraitActive(epigeneticModifiers, braveTraitKey);';
      expect(text).toContain(live);
      input.files.set(
        rel,
        text.replace(
          live,
          'return (epigeneticModifiers?.positive ?? []).includes(braveTraitKey) || isTraitActive(epigeneticModifiers, braveTraitKey);',
        ),
      );
    });
    expectProblem(problems, /^T10 backend\/modules\/competition\/rules\/braveAffinity\.mjs:\d+ hasActiveBrave reads/);
  });

  it('a new consumer file that gives a trait an effect by reading the raw list', () => {
    const problems = planted(input => {
      input.files.set(
        'backend/modules/planted/rawHeart.mjs',
        "export const lucky = mods => (mods.positive.includes('heart') ? 2 : 0);\n",
      );
    });
    expectProblem(problems, /^T10 backend\/modules\/planted\/rawHeart\.mjs:1 lucky reads/);
  });

  it('every raw read form: optional chaining, a quoted key, destructuring, a list-name argument and a display helper', () => {
    const problems = planted(input => {
      input.files.set(
        'backend/modules/planted/rawForms.mjs',
        [
          'export const a = m => m?.dormant?.length ?? 0;',
          "export const b = m => m['hidden'];",
          'export function c(m) {',
          '  const { negative } = m;',
          '  return negative;',
          '}',
          "export const d = (m, read) => read(m, 'positive');",
          'export const e = ({ positive }) => positive;',
          'export const f = m => visibleTraitKeys(m);',
          '',
        ].join('\n'),
      );
    });
    for (const [line, fn] of [
      [1, 'a'],
      [2, 'b'],
      [4, 'c'],
      [7, 'd'],
      [8, 'e'],
      [9, 'f'],
    ]) {
      expectProblem(problems, new RegExp(`^T10 backend/modules/planted/rawForms\\.mjs:${line} ${fn} reads`));
    }
  });

  it('a raw read that names a trait fails even inside an allowlisted function', () => {
    const rel = 'backend/modules/traits/services/traitRevealEngine.mjs';
    const problems = planted(input => {
      const text = input.files.get(rel);
      const live = 'const active = [...new Set([...next.positive, ...next.negative])].sort();';
      expect(text).toContain(live);
      input.files.set(
        rel,
        text.replace(live, `${live}\n  const heartBoost = next.positive.includes('heart') ? 1 : 0;`),
      );
    });
    expectProblem(
      problems,
      /^T10 backend\/modules\/traits\/services\/traitRevealEngine\.mjs:\d+ \w+ decides "heart" on the raw list/,
    );
  });

  it('an allowlist entry that no longer matches a raw read is stale', () => {
    const rel = 'backend/modules/breeding/services/predictionHorseView.mjs';
    const problems = planted(input => {
      const text = input.files.get(rel);
      expect(text).toMatch(/asFlagArray\(modifiers\.positive\)/);
      input.files.set(
        rel,
        text
          .split('\n')
          .filter(line => !/asFlagArray\(modifiers\.(?:positive|negative)\)/.test(line))
          .join('\n'),
      );
    });
    expectProblem(
      problems,
      /^T10 raw-read allowlist entry .*predictionHorseView\.mjs withoutHidden matches no raw read/,
    );
  });

  it('ignores strings, comments and spread identifiers named like the lists', () => {
    const problems = planted(input => {
      input.files.set(
        'backend/modules/planted/notRaw.mjs',
        [
          '// m.positive is mentioned in a comment',
          "export const perm = 'traits.hidden.view';",
          'export const ids = hidden => [...hidden];',
          'export const sql = hidden => `WHERE NOT (id = ANY(${hidden}))`;',
          '',
        ].join('\n'),
      );
    });
    expect(problems.filter(p => p.includes('planted/notRaw'))).toEqual([]);
  });
});

describe('round 2: lists grown after their initializer, nested destructuring, and gate-API effects', () => {
  const disc = discConfigPath;
  const liveReturn = ['  return {', '    beneficial: braveFavorsDiscipline(discipline) ? [braveTraitKey] : [],'].join(
    '\n',
  );

  const replantDiscipline = body =>
    planted(input => {
      const text = braveOnlyConfig;
      expect(text).toContain(liveReturn);
      input.files.set(disc, text.replace(liveReturn, body));
    }, noAllowlist);

  it("T8: 'focused' pushed onto a const list after its initializer is advertised", () => {
    const problems = replantDiscipline(
      [
        '  const favored = [];',
        '  if (braveFavorsDiscipline(discipline)) favored.push(braveTraitKey);',
        "  favored.push('focused');",
        '  return {',
        '    beneficial: favored,',
      ].join('\n'),
    );
    expectProblem(
      problems,
      /^T8 backend\/modules\/competition\/rules\/disciplineConfig\.mjs gives "focused" an effect/,
    );
  });

  it("T8: 'focused' added by shorthand property, unshift, splice, concat or an index assignment", () => {
    for (const grow of [
      "beneficial.unshift('focused');",
      "beneficial.splice(0, 0, 'focused');",
      "beneficial.concat(['focused']);",
      "beneficial[1] = 'focused';",
      "beneficial.push(...['focused']);",
    ]) {
      const problems = replantDiscipline(
        [
          '  const beneficial = braveFavorsDiscipline(discipline) ? [braveTraitKey] : [];',
          `  ${grow}`,
          '  return {',
          '    beneficial,',
        ].join('\n'),
      );
      expectProblem(
        problems,
        /^T8 backend\/modules\/competition\/rules\/disciplineConfig\.mjs gives "focused" an effect/,
      );
    }
  });

  it('T8: a const list handed to another function or aliased fails closed', () => {
    for (const hand of ['addExtras(favored);', 'const alias = favored;\n  alias.push(extra());']) {
      const problems = replantDiscipline(
        ['  const favored = [];', `  ${hand}`, '  return {', '    beneficial: favored,'].join('\n'),
      );
      expectProblem(
        problems,
        /^T8 backend\/modules\/competition\/rules\/disciplineConfig\.mjs: a beneficial list cannot be resolved/,
      );
    }
  });

  it('T8: a const list that is only read and returned still resolves', () => {
    const problems = replantDiscipline(
      [
        '  const favored = [];',
        '  if (braveFavorsDiscipline(discipline)) favored.push(braveTraitKey);',
        '  return {',
        '    beneficial: favored,',
      ].join('\n'),
    );
    expect(problems.filter(p => p.startsWith('T8'))).toEqual([]);
  });

  it('T10: nested destructuring of epigeneticModifiers, with or without defaults, in declarations and parameters', () => {
    const problems = planted(input => {
      input.files.set(
        'backend/modules/planted/nestedRaw.mjs',
        [
          'export function a(horse) {',
          '  const { epigeneticModifiers: { positive = [] } = {} } = horse;',
          "  return positive.includes('heart') ? 3 : 0;",
          '}',
          'export const b = horses => horses.map(({ epigeneticModifiers: { positive } }) => positive);',
          'export function c(horse) {',
          '  const { epigeneticModifiers: { negative } } = horse;',
          '  return negative;',
          '}',
          'export function d({ epigeneticModifiers: { dormant } = {} } = {}) {',
          '  return dormant;',
          '}',
          '',
        ].join('\n'),
      );
    });
    for (const [line, fn] of [
      [2, 'a'],
      [5, 'b'],
      [7, 'c'],
      [10, 'd'],
    ]) {
      expectProblem(problems, new RegExp(`^T10 backend/modules/planted/nestedRaw\\.mjs:${line} ${fn} reads`));
    }
  });

  it('T10: a call to collectActiveTraits is a raw read', () => {
    const problems = planted(input => {
      input.files.set(
        'backend/modules/planted/listedAsActive.mjs',
        "export const f = m => collectActiveTraits(m).includes('heart');\n",
      );
    });
    expectProblem(problems, /^T10 backend\/modules\/planted\/listedAsActive\.mjs:1 f reads/);
  });

  it('T8: an effect gated through the gate list API must be registered for that trait', () => {
    const shapes = {
      keysIncludes: "const bonus = m => (activeTraitKeys(m).includes('focused') ? 3 : 0);",
      setHas: "const bonus = m => (activeTraitSet(m).has('focused') ? 3 : 0);",
      constantKey: "const focused = 'focused';\nconst bonus = m => (isTraitActive(m, focused) ? 3 : 0);",
      derivedSet: "const keys = activeTraitKeys(m0);\nconst bonus = () => (keys.includes('focused') ? 3 : 0);",
      newSet: "const set = new Set(activeTraitKeys(m0));\nconst bonus = () => (set.has('focused') ? 3 : 0);",
    };
    for (const [name, body] of Object.entries(shapes)) {
      const problems = planted(input => {
        input.files.set(
          'backend/modules/planted/gateApi.mjs',
          `import { activeTraitKeys, activeTraitSet, isTraitActive } from '../traits/index.mjs';\nconst m0 = {};\n${body}\n`,
        );
      });
      expect([
        name,
        problems.filter(p => /^T8 backend\/modules\/planted\/gateApi\.mjs gives "focused"/.test(p)).length > 0,
      ]).toEqual([name, true]);
    }
  });

  it('T8: a table of trait bonuses looped through the gate fails unless allowlisted', () => {
    const problems = planted(input => {
      input.files.set(
        'backend/modules/planted/gateTable.mjs',
        [
          "import { isTraitActive } from '../traits/index.mjs';",
          'const bonuses = { focused: 3, curious: 2 };',
          'export const total = m => Object.entries(bonuses).reduce((sum, [trait, points]) => sum + (isTraitActive(m, trait) ? points : 0), 0);',
          '',
        ].join('\n'),
      );
    });
    expectProblem(
      problems,
      /^T8 backend\/modules\/planted\/gateTable\.mjs: a trait key given to the active-trait gate cannot be resolved/,
    );
  });

  it('T8: a gate key registered for the trait in the matrix passes', () => {
    const problems = planted(input => {
      input.files.set(
        'backend/modules/training/services/focusedTraining.mjs',
        `${input.files.get('backend/modules/training/services/focusedTraining.mjs')}\nexport const again = m => activeTraitKeys(m).includes('focused');\n`,
      );
    });
    expect(problems.filter(p => /focusedTraining\.mjs gives "focused"/.test(p))).toEqual([]);
  });
});
