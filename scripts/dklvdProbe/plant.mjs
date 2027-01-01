// Throwaway, never to land: puts one named fault into the working copy; each place must be found exactly once.
import fs from 'node:fs';

const tests = 'backend/modules/horses/__tests__/';
const tori = 'backend/data/breeds/Tori horse.txt';
const spotted = 'backend/data/breeds/Spotted Saddle horse.txt';
const dolehest = 'backend/data/breeds/Dolehest.txt';
const migration =
  'packages/database/prisma/migrations/20261231180000_double_creams_part_three/migration.sql';
const service = 'backend/modules/horses/services/phenotypeCalculationService.mjs';
const naming = 'backend/modules/horses/services/coatColorNaming.mjs';

// Every 1,001st rolled horse with one Cream that `rule` takes gets a name of two Creams.
const rolledName = (rule, name) => [
  [
    service,
    '  return {\n    colorName,\n    shade,\n    isGrey: patterns.isGrey,',
    "  return {\n    colorName: plantedName(genotype, colorName, typeof shadeRng === 'function'),\n    shade,\n    isGrey: patterns.isGrey,",
  ],
  [
    service,
    'export function calculatePhenotype(\n',
    `let plantedCount = 0;
const plantedName = (g, name, rolled) => {
  const plain = g.G_Gray === 'g/g' && (g.LP_LeopardComplex ?? 'lp/lp') === 'lp/lp' && g.Cr_Cream === 'n/Cr';
  const silver = (g.Z_Silver ?? 'n/n') !== 'n/n';
  const dun = String(g.D_Dun).split('/').includes('D');
  const champagne = (g.Ch_Champagne ?? 'n/n') !== 'n/n';
  return rolled && plain && !silver && !dun && ${rule} && ++plantedCount % 1001 === 0 ? '${name}' : name;
};

export function calculatePhenotype(
`,
  ],
];

const faults = {
  toriList: [[tori, '      "SW1/n",\n      "SW1/SW1"\n    ],', '      "SW1/n"\n    ],']],
  spottedOldSplash: [
    [spotted, '      "SW1/n": 0.0974,\n      "SW1/SW1": 0.0026\n', '      "SW1/n": 0.1\n'],
  ],
  twoCreamsAtZero: [[dolehest, '"n/Cr": 0.0783, "Cr/Cr": 0.0017}', '"n/Cr": 0.08, "Cr/Cr": 0}']],
  breedNotInMigration: [
    [migration, / {4}'Tiger Horse', '\{\n[^\n]*\n[^\n]*\n {4}\}'::jsonb,\n/, ''],
  ],
  wrongCorrections: [
    [
      `${tests}breedMigrationCorrections.mjs`,
      "    'Puruca',\n    'Quarter Pony',\n    'Turkoman horse',\n",
      "    'Dolehest',\n    'Quarter Pony',\n    'Turkoman horse',\n",
    ],
  ],
  // The name belongs to another horse of the same breeds, so the list of names stays as it is.
  oneHorseFoalList: [
    [
      naming,
      '  return nameFromState(readState(genotype, roanShows));',
      `  const s = readState(genotype, roanShows);
  if (s.cream === 2 && s.base === 'bay' && s.dun && s.roan && !s.silver && !s.champagne && !s.pearl) {
    return 'Perlino Roan';
  }
  return nameFromState(s);`,
    ],
  ],
  oneHorseLandingOne: rolledName('!champagne', 'Cremello'),
  oneHorseIvory: rolledName('champagne', 'Ivory Champagne'),
};

const fault = faults[process.argv[2]];
if (!fault) {
  throw new Error(`no fault ${process.argv[2]}`);
}
for (const [file, from, to] of fault) {
  const parts = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split(from);
  if (parts.length !== 2) {
    throw new Error(`${file}: found ${parts.length - 1} times`);
  }
  fs.writeFileSync(file, parts.join(to));
}
console.log(`planted ${process.argv[2]}`);
