// THROWAWAY (Equoria-yaagy.7): makes, on the GitHub runner only, the copies of the leaderboard
// services that read stored totals, and gives the settlement its way A writes. No product file is
// changed in the repository. Never lands.
import { cpSync, readFileSync, writeFileSync } from 'node:fs';

if (process.env.GITHUB_ACTIONS !== 'true') {
  throw new Error('refusing: changes files, runs only on a GitHub runner');
}

const change = (file, from, to) => {
  const text = readFileSync(file, 'utf8');
  const parts = text.split(from);
  if (parts.length !== 2) {
    throw new Error(`${file}: ${parts.length - 1} places match ${JSON.stringify(from)}, wanted 1`);
  }
  writeFileSync(file, parts.join(to));
};
const importing = names => `import { ${names} } from '../../../trialSql.mjs';\n`;
const prepend = (file, text) => writeFileSync(file, text + readFileSync(file, 'utf8'));

for (const way of ['A', 'B', 'AOnce', 'BOnce']) {
  const services = `modules/leaderboards/servicesTrial${way}`;
  const controllers = `modules/leaderboards/controllersTrial${way}`;
  cpSync('modules/leaderboards/services', services, { recursive: true });
  cpSync('modules/leaderboards/controllers', controllers, { recursive: true });

  const records = `${services}/boardRecords.mjs`;
  change(
    records,
    'const playerRecords = Prisma.sql`',
    `const playerRecords = trialPlayerRecords('${way}');\nexport const playerRecordsToday = Prisma.sql\``,
  );
  change(
    records,
    'const playerLifetimeEarnings = playerIds => {',
    `const playerLifetimeEarnings = ${way.endsWith('Once') ? 'trialEarningsOnce' : 'trialEarnings'}('${way}');\nexport const playerLifetimeEarningsToday = playerIds => {`,
  );
  prepend(records, importing('trialPlayerRecords, trialEarnings, trialEarningsOnce'));

  const horses = `${services}/horseBoardQueries.mjs`;
  change(
    horses,
    'const lifetimeRecords = (only, few) => {',
    `const lifetimeRecords = (only, few) =>\n  few ? countedRecords(only, few) : trialHorseRecords('${way}', only);\nconst countedRecords = (only, few) => {`,
  );
  prepend(horses, importing('trialHorseRecords'));

  for (const file of ['boardsController.mjs', 'ownHorsesController.mjs']) {
    const path = `${controllers}/${file}`;
    writeFileSync(
      path,
      readFileSync(path, 'utf8').replaceAll("'../services/", `'../servicesTrial${way}/`),
    );
  }
}

// The answers of the comparison are whole boards: for those the script lifts the transaction's
// five seconds; every timing and crowd keeps them.
for (const services of [
  'services',
  'servicesTrialA',
  'servicesTrialB',
  'servicesTrialAOnce',
  'servicesTrialBOnce',
]) {
  change(
    `modules/leaderboards/${services}/boardService.mjs`,
    "const oneSnapshot = { isolationLevel: 'RepeatableRead', maxWait: 10_000 };",
    "const oneSnapshot = {\n  isolationLevel: 'RepeatableRead',\n  maxWait: 10_000,\n  get timeout() {\n    return globalThis.trialTimeout ?? 5000;\n  },\n};",
  );
}

// Way A writes after the monthly rows of each kind, when the measurement sets the function.
const monthly = 'utils/monthlyTotals.mjs';
change(
  monthly,
  '  for (const horseId of [...horses.keys()].sort((a, b) => a - b)) {',
  '  await globalThis.trialAtSettlement?.(db, results, true);\n  for (const horseId of [...horses.keys()].sort((a, b) => a - b)) {',
);
change(
  monthly,
  '    await addHorseMonthlyTotals(db, horseId, horses.get(horseId), at);\n  }\n',
  '    await addHorseMonthlyTotals(db, horseId, horses.get(horseId), at);\n  }\n  await globalThis.trialAtSettlement?.(db, results, false);\n',
);
process.stdout.write('TRIAL copies made\n');
