/**
 * The horse look scripts check their seed option before they start
 * (Equoria-xg379).
 *
 * Proves, for each of the six scripts that draw:
 *   - the exported function refuses a seed under 32 characters, dry run or
 *     apply, before it touches its database client; spaces around it do not count;
 *   - a seed of 32 characters goes on to the client;
 *   - the command stops the same way before it reaches a database, and prints
 *     neither the seed nor a summary.
 * No database is read or written: the client here throws when touched, and
 * nothing listens at the commands' DATABASE_URL.
 */

import { describe, it, expect } from '@jest/globals';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { alignAppearanceShades } from './align-appearance-shades.mjs';
import { backfillAppearanceHair } from './backfill-appearance-hair.mjs';
import { backfillAppearanceMarkings } from './backfill-appearance-markings.mjs';
import { backfillAppearancePigment, seededRunConfirmation } from './backfill-appearance-pigment.mjs';
import { backfillAppearanceTendencies } from './backfill-appearance-tendencies.mjs';
import { drawExistingHorseCurls } from './draw-existing-horse-curls.mjs';

const tooShort = 'the seed needs at least 32 characters';
const refusal = `Refusing to run: ${tooShort}.`;
/** A made-up text of exactly `length` characters, plainly not a real seed. */
const testText = length => 'testTextOnly'.padEnd(length, '-').slice(0, length);

const scripts = [
  ['align-appearance-shades', alignAppearanceShades],
  ['backfill-appearance-hair', backfillAppearanceHair],
  ['backfill-appearance-markings', backfillAppearanceMarkings],
  ['backfill-appearance-pigment', backfillAppearancePigment],
  ['backfill-appearance-tendencies', backfillAppearanceTendencies],
  ['draw-existing-horse-curls', drawExistingHorseCurls],
];
const shortSeeds = [
  ['1 character', testText(1)],
  ['31 characters', testText(31)],
  ['31 characters and spaces', `  ${testText(31)}   `],
];

/** A client that throws at the first use, and says so. */
const untouchableClient = () =>
  new Proxy(
    {},
    {
      get() {
        throw new Error('the client was used');
      },
    },
  );

const command = async (script, ...args) => {
  const scriptPath = fileURLToPath(new URL(`./${script}.mjs`, import.meta.url));
  const env = { ...process.env, DATABASE_URL: 'postgresql://nobody:nothing@127.0.0.1:1/noSuchDatabase' };
  try {
    const done = await promisify(execFile)(process.execPath, [scriptPath, ...args], { env });
    return { code: 0, output: done.stdout + done.stderr };
  } catch (error) {
    return { code: error.code, output: error.stdout + error.stderr };
  }
};

describe.each(scripts)('%s: the length of the seed', (script, draw) => {
  it.each(shortSeeds)('the function refuses %s before it uses the client', async (_label, seed) => {
    for (const apply of [false, true]) {
      const error = await draw({ seed, apply, client: untouchableClient(), log: () => {} }).catch(caught => caught);
      expect(error).toBeInstanceOf(TypeError);
      expect(error.message).toBe(`${draw.name}: ${tooShort}`);
    }
  });

  it('the function goes on to the client with 32 characters', async () => {
    for (const apply of [false, true]) {
      await expect(draw({ seed: testText(32), apply, client: untouchableClient(), log: () => {} })).rejects.toThrow(
        'the client was used',
      );
    }
  });

  it('the command refuses 31 characters before any database, and goes on with 32', async () => {
    const confirm = '--confirm-database=noSuchDatabase';
    const refused = await command(script, `--seed=${testText(31)}`, '--apply', confirm);
    expect(refused.code).toBe(1);
    expect(refused.output).toContain(refusal);
    expect(refused.output).not.toContain(testText(31));
    expect(refused.output).not.toMatch(/"mode"|failed/);

    // Nothing listens at that address, so this one fails there and not at the check.
    const wentOn = await command(script, `--seed=${testText(32)}`, '--apply', confirm);
    expect(wentOn.code).toBe(1);
    expect(wentOn.output).toContain(`${script} failed`);
    expect(wentOn.output).not.toContain(refusal);
    expect(wentOn.output).not.toContain(testText(32));
  }, 60000);
});

describe('seededRunConfirmation: the length of the seed', () => {
  const databaseUrl = 'postgresql://nobody:nothing@127.0.0.1:1/noSuchDatabase';
  const confirmed = ['--apply', '--confirm-database=noSuchDatabase'];

  it.each(shortSeeds)('refuses %s, dry run or apply, and hands no seed on', (_label, seed) => {
    for (const argv of [[], confirmed]) {
      expect(seededRunConfirmation({ argv: [`--seed=${seed}`, ...argv], databaseUrl })).toEqual({
        apply: argv.length > 0,
        ok: false,
        seed: null,
        message: refusal,
      });
    }
  });

  it('accepts 32 characters and hands them on unchanged', () => {
    for (const argv of [[], confirmed]) {
      const seed = testText(32);
      expect(seededRunConfirmation({ argv: [`--seed=${seed}`, ...argv], databaseUrl })).toMatchObject({
        ok: true,
        seed,
      });
    }
  });

  it('still asks for the option when it is missing or blank', () => {
    for (const argv of [[], ['--seed='], ['--seed=   ']]) {
      const { ok, seed, message } = seededRunConfirmation({ argv, databaseUrl });
      expect({ ok, seed }).toEqual({ ok: false, seed: null });
      expect(message).toContain('Refusing to run without --seed=');
    }
  });
});
