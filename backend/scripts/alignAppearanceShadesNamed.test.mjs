/**
 * align-appearance-shades (Equoria-8xxnf.48): which horses a run names. The
 * corrections themselves are in alignAppearanceShades.test.mjs.
 *
 *   - `writtenIds` holds every horse that was written and no other, also when the
 *     run stops halfway: with a snapshot it is the only way back.
 *   - `--ids` limits the command to those horses. A list it cannot read, or an
 *     unknown option, is refused and never read as "all".
 *
 * Real database; every horse is this file's own.
 */

import { describe, it, expect, beforeAll, afterEach } from '@jest/globals';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import prisma from '../../packages/database/prismaClient.mjs';
import { alignAppearanceShades, needsAttention } from './align-appearance-shades.mjs';
import { buildNamedPigmentBlock } from '../modules/horses/services/appearancePigmentRecord.mjs';
import { seededRng } from '../__tests__/helpers/seededRng.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';

const stamp = `shadeNamedTests${Date.now()}`;
const seed = `${stamp}seed`;
const ownedIds = [];
let morgan;

const colorGenotype = {
  E_Extension: 'E/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};
const phenotype = {
  colorName: 'Honey Bay',
  shade: 'honey',
  modifiers: { isSooty: false, hasPangare: false, isFlaxen: false, isRabicano: false },
  faceMarking: 'star',
  legMarkings: { frontLeft: 'none', frontRight: 'sock', hindLeft: 'none', hindRight: 'none' },
};

/** A hidden record whose pigment reads as `colorName`. */
const hidden = (colorName, sooty = 210) => ({
  recordVersion: 1,
  modelVersion: 1,
  status: 'current',
  values: { bayBlackDistribution: 500, sooty, pangare: 220, flaxen: 230 },
  provenance: { kind: 'legacySeed' },
  problems: [],
  pigment: buildNamedPigmentBlock({ phenotype: { colorName }, rng: seededRng(7) }),
});

/** Honey Bay horses, one per name given: the name their hidden pigment reads as. */
async function saveHorses(...hiddenNames) {
  const ids = [];
  for (const hiddenName of hiddenNames) {
    const horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        colorGenotype,
        phenotype,
        name: `${stamp}${ownedIds.length}`,
        sex: 'Mare',
        age: 4,
        breedId: morgan.id,
        dateOfBirth: gameCalendarDate(new Date(), 0),
      }),
    });
    ownedIds.push(horse.id);
    ids.push(horse.id);
    await prisma.horse.update({
      where: { id: horse.id },
      data: { colorGenotype, phenotype, appearanceTendencies: hidden(hiddenName) },
    });
  }
  return ids;
}
const wrong = 'Liver Chestnut';
const right = 'Honey Bay';

const rowOf = id => prisma.horse.findUnique({ where: { id } });
const run = (horseIds, options = {}) => alignAppearanceShades({ horseIds, seed, log: () => {}, ...options });

beforeAll(async () => {
  morgan = await prisma.breed.findUnique({ where: { name: 'Morgan' } });
  if (!morgan) {
    throw new Error('Morgan is missing; run npm run seed:breeds.');
  }
});

afterEach(async () => {
  await prisma.horse.deleteMany({ where: { id: { in: ownedIds.splice(0) } } });
});

describe('writtenIds', () => {
  it('holds exactly the corrected horse, asks for no attention, and is empty in a dry run', async () => {
    const ids = await saveHorses(right, wrong, right);
    expect(await run(ids)).toMatchObject({ scanned: 3, toWrite: 1, writtenIds: [] });
    const summary = await run(ids, { apply: true });
    expect(summary).toMatchObject({ scanned: 3, written: 1, writtenIds: [ids[1]] });
    expect(needsAttention(summary)).toBe(false);
    expect(await run(ids, { apply: true })).toMatchObject({ alreadyFits: 3, writtenIds: [] });
  });

  it('leaves out a horse whose write failed and one that changed during the run', async () => {
    const [failing, changing, written] = await saveHorses(wrong, wrong, wrong);
    let writes = 0;
    const client = {
      $queryRaw: (...args) => prisma.$queryRaw(...args),
      $transaction: async work => {
        writes++;
        if (writes === 1) {
          throw new Error('connection lost');
        }
        if (writes === 2) {
          const appearanceTendencies = hidden(wrong, 211);
          await prisma.horse.update({ where: { id: changing }, data: { appearanceTendencies } });
        }
        return prisma.$transaction(work);
      },
    };
    expect(await run([failing, changing, written], { apply: true, client })).toMatchObject({
      writtenIds: [written],
      failedIds: [failing],
      changedDuringRunIds: [changing],
    });
  });

  it('is still printed when the run stops halfway', async () => {
    const ids = await saveHorses(wrong, wrong, wrong);
    let batches = 0;
    const client = {
      $queryRaw: (...args) => {
        batches++;
        return batches > 1 ? Promise.reject(new Error('stopped')) : prisma.$queryRaw(...args);
      },
      $transaction: work => prisma.$transaction(work),
    };
    const logged = [];
    const stopped = run(ids, { apply: true, batchSize: 2, client, log: line => logged.push(line) });
    await expect(stopped).rejects.toThrow('stopped');
    expect(logged).toHaveLength(2);
    expect(logged[0]).toMatch(/^Stopped before the end/);
    expect(JSON.parse(logged[1])).toMatchObject({ written: 2, writtenIds: ids.slice(0, 2) });
  });
});

describe('the command with --ids', () => {
  const command = async (...args) => {
    const scriptPath = fileURLToPath(new URL('./align-appearance-shades.mjs', import.meta.url));
    try {
      const { stdout, stderr } = await promisify(execFile)(process.execPath, [scriptPath, ...args]);
      return { code: 0, output: stdout + stderr };
    } catch (error) {
      return { code: error.code, output: `${error.stdout}${error.stderr}` };
    }
  };
  const applying = async () => {
    const [{ database }] = await prisma.$queryRaw`SELECT current_database() AS database`;
    return [`--seed=${seed}`, '--apply', `--confirm-database=${database}`];
  };

  it('corrects the named horses and leaves another wrong horse untouched', async () => {
    const [first, second, other] = await saveHorses(wrong, wrong, wrong);
    const before = await rowOf(other);
    const { code, output } = await command(...(await applying()), `--ids=${second},${first}`);
    expect(code).toBe(0);
    expect(output).not.toContain(seed);
    const summary = JSON.parse(/^\{$[\s\S]*?^\}$/m.exec(output)[0]);
    expect(summary).toMatchObject({ scanned: 2, written: 2, writtenIds: [first, second] });
    expect(await rowOf(other)).toEqual(before);
    expect(await run([first, second])).toMatchObject({ alreadyFits: 2, toWrite: 0 });
  }, 60000);

  // GOOD stands for the number of a horse that needs the correction.
  it.each([
    '--ids=',
    '--ids= ',
    '--ids=abc',
    '--ids',
    '--ids GOOD',
    '--ids=GOOD,',
    '--ids=GOOD,abc',
    '--ids=0',
    '--ids=-1',
    '--ids=1.5',
    '--ids=99999999999',
    '--ids=GOOD --ids=GOOD',
    '--id=GOOD',
    'ids=GOOD',
  ])(
    '"%s" is refused with exit 1 and writes nothing',
    async typed => {
      const [id] = await saveHorses(wrong);
      const before = await rowOf(id);
      const args = typed === '--ids= ' ? [typed] : typed.replaceAll('GOOD', id).split(' ');
      const refused = await command(...(await applying()), ...args);
      expect(refused.code).toBe(1);
      expect(refused.output).toMatch(/Refusing/);
      expect(refused.output).not.toMatch(/"mode"|--apply confirmed/);
      expect(await rowOf(id)).toEqual(before);
    },
    60000,
  );

  it('refuses a mistyped seed option without printing it', async () => {
    const refused = await command(`--seed=${seed}`, `--sede=${seed}`);
    expect(refused.code).toBe(1);
    expect(refused.output).toMatch(/Refusing/);
    expect(refused.output).not.toContain(seed);
  }, 60000);
});
