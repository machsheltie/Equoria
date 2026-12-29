// Breaks the behavior one way at a time and names the cases that then fail. Throwaway.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const front = path.join(import.meta.dirname, '..');
const ring = 'src/components/marketplace/RingPanel.tsx';
const edit = 'src/components/marketplace/EditListing.tsx';
const hook = 'src/hooks/api/useMarketplace.ts';
const breed = 'src/pages/horse-detail/stud/BreedToStallion.tsx';
const pair = 'src/components/marketplace/StudPairing.tsx';
const R = 'src/components/marketplace/__tests__/RingPanel.test.tsx';
const B = 'src/components/marketplace/__tests__/SaleBooks.test.tsx';
const guard = 'if (cannotAfford || isBuying(client, horse.id)) return;';
const shut = 'aria-disabled={cannotAfford || buy.isPending || undefined}';
const taken = 'setSeen({ listed: listedPrice, price: current })';
const faults = [
  ['buy: no check for a running purchase', ring, guard, 'if (cannotAfford) return;', R],
  [
    'buy: only the last render is asked',
    ring,
    guard,
    'if (cannotAfford || buy.isPending) return;',
    R,
  ],
  ['buy: the button keeps the old price', ring, 'inEq(buy.price)', 'inEq(listedPrice)', R],
  [
    'buy: the old price is sent',
    hook,
    '{ horseId, price, color },',
    '{ horseId, price: listedPrice, color },',
    R,
  ],
  ['buy: the new price is not taken over', hook, taken, 'void current', R],
  [
    'buy: buys at the new price by itself',
    hook,
    taken,
    `(${taken}, buy.mutate({ horseId, price: current, color }))`,
    R,
  ],
  [
    'buy: the button stays shut after a refusal',
    ring,
    shut,
    'aria-disabled={cannotAfford || buy.isPending || buy.isError || undefined}',
    R,
  ],
  [
    'buy: disabled takes the keyboard away',
    ring,
    shut,
    'disabled={cannotAfford || buy.isPending}',
    R,
  ],
  ['buy: the refusal is not said', ring, '{buy.isError && (', '{false && (', R],
  ['buy: too little money can press', ring, guard, 'if (isBuying(client, horse.id)) return;', R],
  ['buy: the color is not sent', ring, 'color: horse.color }, {', 'color: null }, {', R],
  ['stud: no check for a running request', breed, 'if (isRunning > 0) return;', '', R],
  ['stud: another fee is sent', pair, 'fee={fee}', 'fee={fee + 1}', R],
  [
    'stud: the keyboard is not given back',
    breed,
    '(select.current ?? result.current ?? button.current)?.focus();',
    '',
    R,
  ],
  [
    'edit: no check for a running change',
    edit,
    'if (client.isMutating({ mutationKey: saleListingKeys.change(id) }) > 0) return;',
    '',
    B,
  ],
  [
    'edit: the typed price is sent as the one shown',
    edit,
    'expectedPrice: terms.sale.price',
    'expectedPrice: newPrice',
    B,
  ],
  [
    'edit: the price it has now is not kept',
    edit,
    'return price === undefined ? terms : { ...terms, sale: { price } };',
    'void price; return terms;',
    B,
  ],
  [
    'edit: what was saved is sent again',
    edit,
    'setTerms((before) => done.reduce((now, each) => termsAfter(now, mode, each), before));',
    '',
    B,
  ],
  ['edit: the mode is always sent', edit, 'mode: newMode }', 'mode }', B],
  ['edit: closes though one failed', edit, 'done.every(', 'done.some(', B],
  [
    'edit: the button stays shut after a refusal',
    edit,
    'const isBusy = save.isPending || undefined;',
    'const isBusy = save.isPending || save.isSuccess || undefined;',
    B,
  ],
  [
    'edit: disabled takes the keyboard away',
    edit,
    'aria-disabled={isBusy}\n            aria-busy',
    'disabled={isBusy}\n            aria-busy',
    B,
  ],
];
const out = path.join(import.meta.dirname, 'out');
mkdirSync(out, { recursive: true });
const json = path.join(out, 'one.json');
function run(files) {
  rmSync(json, { force: true });
  const { stdout, stderr } = spawnSync(
    'npx',
    ['vitest', 'run', '--maxWorkers=2', '--reporter=json', `--outputFile=${json}`, ...files],
    { cwd: front, encoding: 'utf8', timeout: 400000 }
  );
  if (!existsSync(json)) return { broken: (stdout + stderr).slice(-1500) };
  const cases = JSON.parse(readFileSync(json, 'utf8')).testResults.flatMap((f) =>
    f.assertionResults.length
      ? f.assertionResults
      : [{ status: 'failed', fullName: f.name, failureMessages: [f.message] }]
  );
  return {
    cases,
    failed: cases.filter(({ status }) => status === 'failed'),
    passed: cases.filter(({ status }) => status === 'passed').length,
  };
}
const lines = [];
const say = (line) => {
  lines.push(line);
  console.log(line);
};
const whole = run([
  'src/components/marketplace',
  'src/pages/horse-detail/stud',
  'src/hooks/api/__tests__',
]);
say(
  `UNBROKEN: ${whole.broken ?? `${whole.passed} passed, ${whole.failed.length} failed of ${whole.cases.length}`}`
);
for (const { fullName, failureMessages } of whole.failed ?? [])
  say(`  FAIL ${fullName}\n${failureMessages.join('\n').slice(0, 1800)}`);
const usual = new Set((whole.failed ?? []).map(({ fullName }) => fullName));
let missed = 0;
for (const [name, file, from, to, test] of faults) {
  const at = path.join(front, file);
  const before = readFileSync(at, 'utf8');
  if (before.split(from).length !== 2) {
    say(`NOT PLANTED ${name}`);
    missed++;
    continue;
  }
  writeFileSync(
    at,
    before.replace(from, () => to)
  );
  const { broken, failed } = run([test]);
  writeFileSync(at, before);
  const caught = (failed ?? []).filter(({ fullName }) => !usual.has(fullName));
  if (caught.length === 0) missed++;
  say(`${broken ? `BROKEN RUN ${broken}` : caught.length ? 'caught' : 'NOT CAUGHT'} | ${name}`);
  for (const { fullName, failureMessages } of caught)
    say(
      `    ${fullName} :: ${failureMessages[0]
        .replaceAll(String.fromCharCode(27), '')
        .split('\n')[0]
        .slice(0, 160)}`
    );
}
rmSync(json, { force: true });
writeFileSync(path.join(out, 'faults.txt'), lines.join('\n'));
process.exit(missed || usual.size ? 1 : 0);
