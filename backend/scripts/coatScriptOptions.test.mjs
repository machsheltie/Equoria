/**
 * coatScriptOptions.test.mjs (Equoria-yew2m, Codex review 1, finding 1)
 *
 * The four coat scripts, run as a person runs them. One that is given an option it does not know stops before it
 * touches the database, so a mistyped or misplaced `--dry-run` can never turn into a real run.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { genesWith, storeHorses } from '../modules/horses/__tests__/leopardStoredCoats.mjs';

const runScript = (script, args, env = {}) =>
  spawnSync(process.execPath, [fileURLToPath(new URL(script, import.meta.url)), ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: 60000,
  });

// Nothing listens there: a script that ignores the option can only fail, never write.
const noDatabase = { DATABASE_URL: 'postgresql://nobody:nobody@127.0.0.1:1/nothing' };

describe('an option a coat script does not know stops it', () => {
  it.each([
    ['./backfill-horse-colors.mjs', ['--dryrun']],
    ['./backfill-horse-colors.mjs', ['--apply']],
    ['./recolor-starter-horses.mjs', ['--dryrun']],
    ['./rename-coat-colors.mjs', ['--apply', '--dry-run']],
    ['./backfill-w20-coat-colors.mjs', ['--apply', '--dry-run']],
  ])(
    '%s %j',
    (script, args) => {
      const { status, stderr } = runScript(script, args, noDatabase);
      expect(stderr).toContain(`Unknown option '${args.at(-1)}'`);
      expect(status).toBe(1);
    },
    90000,
  );
});

describe('backfill-horse-colors.mjs --dry-run', () => {
  let horses;
  beforeAll(async () => {
    horses = await storeHorses(`yew2mDry_${Date.now()}`, [
      { phenotype: null, colorGenotype: genesWith({ LP_LeopardComplex: 'LP/lp' }) },
      { phenotype: null, colorGenotype: {} },
    ]);
  }, 60000);
  afterAll(async () => {
    expect(await horses?.remove()).toBe(2);
  });

  it('says what it would do and writes nothing', async () => {
    const before = await horses.read();
    expect(before.map(({ phenotype }) => phenotype)).toEqual([null, null]);
    const { status, stdout } = runScript('./backfill-horse-colors.mjs', ['--dry-run']);
    expect(status).toBe(0);
    expect(stdout).toContain('DRY RUN');
    expect(stdout).toMatch(/Would update: [1-9]/);
    expect(await horses.read()).toEqual(before);
  }, 90000);
});
