/**
 * Tests a change reaches without sharing its name (Equoria-qm6on): readers of
 * pictures, Prisma models and other files on disk, and importers of changed code.
 *
 * Equoria-mz0at.1 changed breed pictures, GitHub's changed-tests run was green,
 * and master went red: nothing chose coatImages.test.mjs, which lists the folder.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import backendJest from '../jest.config.mjs';
import { selectTests, withoutGitEnv } from '../../scripts/preflight/changed-checks.mjs';
import { alwaysTests, repoRoot, requiredTests, selectForCommit } from '../../scripts/preflight/remote-selection.mjs';

const git = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', env: withoutGitEnv(), maxBuffer: 64 * 1024 * 1024 });
const stem = file => path.basename(file).replace(/\.(?:test|spec)\..+$/, '');
const picture = 'frontend/public/images/breeds/cutout/arabian.webp';
const model = 'packages/database/prisma/models/operations.prisma';

/** Selects from a made-up repository: `tree` maps each file to its text. */
const selectFrom = (tree, changed, { deleted = [] } = {}) => {
  const files = Object.fromEntries([...alwaysTests.map(file => [file, '']), ...Object.entries(tree)]);
  const { backend, frontend, ...rest } = requiredTests({
    changed,
    repoFiles: [...new Set([...Object.keys(files), ...changed])].filter(file => !deleted.includes(file)),
    readText: file => files[file] ?? '',
  });
  return { ...rest, tests: [...backend, ...frontend].filter(file => !alwaysTests.includes(file)) };
};

describe('tests that read a changed file from disk', () => {
  it('chooses the test mz0at.1 missed, for its pictures', () => {
    const test = 'backend/modules/horses/__tests__/coatImages.test.mjs';
    // As the test read when mz0at.1 landed.
    const text = `import { existsSync, readdirSync, readFileSync } from 'node:fs';
      const publicDir = join(repoRoot, 'frontend', 'public');
      const folderOnDisk = join(publicDir, ...entry.folder.split('/').filter(Boolean));
      expect([...named].sort()).toEqual(readdirSync(folderOnDisk).sort());`;
    for (const changed of ['american_saddlebred/palomino.webp', 'american_saddlebred/cutout/amberchampagne1.webp']) {
      expect(selectFrom({ [test]: text }, [`frontend/public/images/breeds/${changed}`]).tests).toEqual([test]);
    }
  });

  const fs = "import { readdirSync, readFileSync } from 'node:fs';\n";
  const reader = 'backend/a/__tests__/reader.test.mjs';
  it.each([
    ['one path', "readdirSync('frontend/public');"],
    ['a folder below public', "readdirSync(join(root, 'frontend/public/images/breeds/cutout'));"],
    ['path parts', "join(root, 'frontend', /* folder */ 'public', name)"],
    ['path parts over several lines', "join(\n  root,\n  'frontend',\n  'public',\n)"],
    ['a sum', "readFileSync('frontend/' + 'public/' + name)"],
    ['a template', '`${root}/frontend/public/${name}`'],
    ['a computed file name', '`${root}/frontend/public/images/breeds/cutout/arab${rest}`'],
    ['a name completed by a sum', "'frontend/public/images/breeds/cutout/arab' + rest"],
    ['a glob', "import.meta.glob('/public/images/**')"],
    ['a relative URL', "new URL('../../../frontend/public/images/', import.meta.url)"],
    ['a Windows path', "'frontend\\\\public\\\\images'"],
    ['a list of folders', "const folders = ['docs/legal', 'frontend/public', 'packages/database'];"],
    ['the folder from inside frontend', "path.join(process.cwd(), 'public', url)"],
    ['part of the path after a constant', "join(publicFolder, 'images/breeds', name)"],
    ['only the file name', "readFileSync(join(folder, 'arabian.webp'))"],
    ['a command', "spawnSync('git ls-files frontend/public | sort')"],
    ['a comment, because in doubt it runs', '// checks `frontend/public`'],
  ])('chooses a reader that names %s', (_, text) => {
    expect(selectFrom({ [reader]: fs + text }, [picture]).tests).toEqual([reader]);
  });

  it('chooses a reader whose path lives in a helper, a script it starts, or game code', () => {
    const tests = {
      'frontend/src/lib/__tests__/helped.test.ts': "import { check } from './helper';",
      'backend/__tests__/started.test.mjs':
        "import { spawnSync } from 'node:child_process'; spawnSync('node', [join(root, 'scripts', 'checks', 'art.mjs')]);",
      'backend/__tests__/constant.test.mjs': `${fs}import { artFolder } from '../a/barrel.mjs'; readdirSync(artFolder);`,
      'backend/__tests__/gameRead.test.mjs': "import { listArt } from '../a/art.mjs';",
      'backend/__tests__/asset.test.mjs': "const art = createRequire(import.meta.url)('../data/art.json');",
    };
    const tree = {
      ...tests,
      'frontend/src/lib/__tests__/helper.ts': "import { check } from './deeper';",
      'frontend/src/lib/__tests__/deeper.ts': `${fs}readdirSync(join(process.cwd(), 'public'));`,
      'scripts/checks/art.mjs': "import { artRoot } from '../lib/artRoot.mjs';",
      'scripts/lib/artRoot.mjs': `${fs}export const artRoot = 'frontend/public';`,
      'backend/a/art.mjs': `${fs}export const artFolder = join('..', 'frontend', 'public'); readdirSync(artFolder);`,
      'backend/a/barrel.mjs': "export { artFolder } from './art.mjs';",
    };
    expect(selectFrom(tree, [picture, 'backend/data/art.json']).tests.sort()).toEqual(Object.keys(tests).sort());
  });

  it('chooses a test that lists folders without naming any, for any file on disk', () => {
    const tree = {
      'backend/__tests__/walks.test.mjs': `${fs}const walk = dir => readdirSync(dir); walk(root);`,
      'backend/__tests__/walksElsewhere.test.mjs': `${fs}readdirSync(join(root, 'backend/data'));`,
      'backend/data/a.json': '',
    };
    expect(selectFrom(tree, [picture]).tests).toEqual(['backend/__tests__/walks.test.mjs']);
  });

  it('leaves out tests that read other folders, or only use the word public', () => {
    const tree = {
      'backend/__tests__/docs.test.mjs': `${fs}readdirSync(join(root, 'docs/legal'));`,
      'backend/__tests__/stud.test.mjs': "send({ mode: 'public' })",
      'backend/__tests__/otherPicture.test.mjs': `${fs}readFileSync('frontend/public/images/tack/bridle.webp');`,
      'docs/legal/terms.md': '',
      'frontend/public/images/tack/bridle.webp': '',
    };
    expect(selectFrom(tree, [picture]).tests).toEqual([]);
  });

  it('counts every file under frontend/public as data, script files too', () => {
    const tree = { [reader]: `${fs}readdirSync('frontend/public');` };
    expect(selectFrom(tree, ['frontend/public/sw.js']).tests).toEqual([reader]);
  });

  it('chooses a test that reads a changed code file from disk by its name', () => {
    const tree = {
      // As HorsePage.test.tsx reads them.
      'frontend/src/pages/a/__tests__/route.test.tsx': `${fs}const read = f => readFileSync(join(dir, f));
        read('nav-items.tsx') + read('App.tsx') + read('pages/HorseDetailPage.tsx');`,
      // Names it, but reads nothing from disk.
      'frontend/src/__tests__/words.test.ts': "expect(label).toBe('App.tsx');",
    };
    for (const changed of ['App.tsx', 'nav-items.tsx', 'pages/HorseDetailPage.tsx']) {
      expect(selectFrom(tree, [`frontend/src/${changed}`]).tests).toEqual([
        'frontend/src/pages/a/__tests__/route.test.tsx',
      ]);
    }
  });

  it('does not take an import or a mock for a read by name, so a hub stays a hub', () => {
    const service = 'backend/a/services/shared.mjs';
    const tree = Object.fromEntries(
      Array.from({ length: 41 }, (_, n) => [
        `backend/a/hub${n}.test.mjs`,
        `${fs}import a from './services/shared.mjs';
         jest.unstable_mockModule('./services/shared.mjs', () => ({}));
         await import('./services/shared.mjs'); vi.mock('./services/shared.mjs');`,
      ]),
    );
    expect(selectFrom(tree, [service]).tests).toEqual([]);
  });

  it('chooses schema readers for a model, and leaves out tests of one named migration', () => {
    const tree = {
      'backend/__tests__/models.test.mjs': `${fs}readdirSync(join(root, 'packages/database/prisma', 'models'));`,
      'backend/__tests__/oneBreed.test.mjs': `${fs}readFileSync('packages/database/prisma/migrations/20260101000000_oneBreed/migration.sql');`,
      'backend/__tests__/allMigrations.test.mjs': `${fs}readdirSync('packages/database/prisma/migrations');`,
      'packages/database/prisma/migrations/20260101000000_oneBreed/migration.sql': '',
      // Many migrations share a file name, so the name alone must not choose their tests.
      ...Object.fromEntries(
        Array.from({ length: 12 }, (_, n) => [`packages/database/prisma/migrations/${n}_x/migration.sql`, '']),
      ),
    };
    const migration = name => `packages/database/prisma/migrations/${name}/migration.sql`;
    expect(selectFrom(tree, [model]).tests).toEqual(['backend/__tests__/models.test.mjs']);
    const always = ['breedMigrationReplay.integration', 'breedMigrationSeedParity'];
    const chosen = name =>
      selectFrom(tree, [migration(name)])
        .tests.map(stem)
        .filter(name => !always.includes(name));
    // 'models' names packages/database/prisma, which holds the migrations as well.
    expect(chosen('20261229000000_new')).toEqual(['allMigrations', 'models']);
    expect(chosen('20260101000000_oneBreed')).toEqual(['allMigrations', 'models', 'oneBreed']);
  });
});

describe('tests that load changed code', () => {
  const service = 'backend/a/services/birthAppearance.mjs';

  it('chooses direct importers whatever they are called, a deleted file and mocks included', () => {
    const tree = {
      'backend/a/__tests__/birthAppearanceBreeds.test.mjs': "import { roll } from '../services/birthAppearance.mjs';",
      'backend/a/__tests__/later.test.mjs': "await import('../services/birthAppearance.mjs?fresh=1');",
      'backend/a/__tests__/other.test.mjs': "import { roll } from '../services/birthDate.mjs';",
      'frontend/src/a/__tests__/alias.test.tsx': "vi.mock('@/a/Panel');",
    };
    const panel = 'frontend/src/a/Panel.tsx';
    const expected = Object.keys(tree).filter(file => !file.includes('other'));
    expect(selectFrom(tree, [service, panel]).tests).toEqual(expected);
    expect(selectFrom(tree, [service, panel], { deleted: [service, panel] }).tests).toEqual(expected);
  });

  it('follows one component in between, through an index file too, and stops there', () => {
    const tree = {
      'frontend/src/ui/Page.tsx': "import Panel from './Panel';",
      'frontend/src/ui/index.ts': "export { default as Panel } from './Panel';",
      'frontend/src/ui/Extra.tsx': "import Page from './Page';",
      'frontend/src/ui/page.test.tsx': "import('../ui/Page');",
      'frontend/src/ui/barrel.test.tsx': "import { Panel } from '@/ui';",
      'frontend/src/ui/extra.test.tsx': "import Extra from './Extra';",
    };
    expect(selectFrom(tree, ['frontend/src/ui/Panel.tsx']).tests).toEqual([
      'frontend/src/ui/barrel.test.tsx',
      'frontend/src/ui/page.test.tsx',
    ]);
  });

  it('chooses every user of a changed test helper', () => {
    const tree = {
      'backend/a/__tests__/uses.test.mjs': "import './helpers/one.mjs';",
      'backend/a/__tests__/helpers/one.mjs': "import './two.mjs';",
    };
    expect(selectFrom(tree, ['backend/a/__tests__/helpers/two.mjs']).tests).toEqual([
      'backend/a/__tests__/uses.test.mjs',
    ]);
  });

  it('names a hub and its tests instead of running them all', () => {
    const importers = count =>
      Object.fromEntries(
        Array.from({ length: count }, (_, n) => [
          `backend/a/hub${n}.test.mjs`,
          "import './services/birthAppearance.mjs';",
        ]),
      );
    const small = selectFrom(importers(40), [service]);
    expect(small).toMatchObject({ overCap: [], hubs: [] });
    expect(small.tests).toHaveLength(40);
    const big = selectFrom(importers(41), [service]);
    expect(big.tests).toEqual([]);
    expect(big.overCap).toHaveLength(41);
    expect(big.hubs).toEqual([{ file: service, tests: 41 }]);
  });
});

describe('where the choice is used', () => {
  it('keeps them outside the caps, on the laptop too', () => {
    const changedTests = Array.from({ length: 50 }, (_, n) => `backend/change${String(n).padStart(2, '0')}.test.mjs`);
    const reader = 'backend/reader.test.mjs';
    const files = [reader, ...changedTests];
    const { backend } = selectTests({
      changed: [picture, ...changedTests],
      repoFiles: files,
      exists: file => files.includes(file),
      readText: file => (file === reader ? "import 'node:fs'; 'frontend/public'" : ''),
      caps: { backend: 1, frontend: 1 },
    });
    expect(backend.selected).toEqual([changedTests[0], reader]);
    expect(backend.dropped).toEqual(changedTests.slice(1));
  });

  it("runs the check of this repository's test names when a test is deleted or renamed", () => {
    const own = 'backend/__tests__/relatedTestSelection.test.mjs';
    const gone = 'frontend/src/old.test.tsx';
    expect(selectFrom({ [own]: '' }, [gone], { deleted: [gone] }).tests).toEqual([own]);
    expect(selectFrom({ [own]: '', [gone]: '' }, [gone]).tests).toEqual([gone]);
  });

  let tempRepo;
  afterAll(() => {
    if (tempRepo) {
      rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('reads helpers and components from the commit, not from the working tree', async () => {
    tempRepo = mkdtempSync(path.join(os.tmpdir(), 'relatedTestSelection-'));
    const write = (file, text) => {
      mkdirSync(path.dirname(path.join(tempRepo, file)), { recursive: true });
      writeFileSync(path.join(tempRepo, file), text);
    };
    const commit = () => {
      git(tempRepo, 'add', '-A');
      git(tempRepo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'fixture');
      return git(tempRepo, 'rev-parse', 'HEAD').trim();
    };
    git(tempRepo, 'init', '-q');
    write('backend/jest.config.mjs', 'export default {};');
    write(alwaysTests[0], '');
    write('frontend/src/Page.tsx', "import './Panel';");
    write('frontend/src/Panel.tsx', 'export default 1;');
    write('frontend/src/page.test.tsx', "import './Page';");
    write('frontend/src/__tests__/art.ts', "import 'node:fs'; join('public', 'images');");
    write('frontend/src/art.test.ts', "import './__tests__/art';");
    const base = commit();
    write('frontend/src/Panel.tsx', 'export default 2;');
    write(picture, '');
    const sha = commit();
    write('frontend/src/Page.tsx', '');
    write('frontend/src/__tests__/art.ts', '');
    const selected = await selectForCommit({ sha, base, cwd: tempRepo });
    expect(selected.problems).toEqual([]);
    expect(selected.frontend).toEqual(['frontend/src/art.test.ts', 'frontend/src/page.test.tsx']);
  });
});

describe('the tests of this repository', () => {
  const texts = new Map();
  const readText = file => {
    if (!texts.has(file)) {
      texts.set(file, readFileSync(path.join(repoRoot, file), 'utf8'));
    }
    return texts.get(file);
  };
  const backendIgnore = backendJest.testPathIgnorePatterns.map(pattern => new RegExp(pattern));
  let repoFiles;
  const select = changed => {
    const { backend, frontend } = requiredTests({ changed: [changed], repoFiles, readText, backendIgnore });
    return [...backend, ...frontend];
  };
  beforeAll(() => {
    repoFiles = git(repoRoot, 'ls-files', '-z').split('\0').filter(Boolean);
  });
  afterAll(() => texts.clear());

  it('chooses every test found by a plain search for the public folder, and not the whole suite', () => {
    // A second opinion that shares no code with the selection.
    const opensPublic = /(?:join|resolve|URL)\([^;]*?(?:frontend\/|\.\.\/|frontend['"], *['"]|cwd\(\), *['"])public\b/;
    const everyTest = repoFiles.filter(file => /^(?:backend|frontend\/src)\/.+\.(?:test|spec)\.[^.]+$/.test(file));
    const readers = everyTest.filter(
      file => /['"](?:node:)?fs['"]/.test(readText(file)) && opensPublic.test(readText(file)),
    );
    expect(readers.length).toBeGreaterThanOrEqual(10);
    const chosen = select(picture);
    expect(chosen).toEqual(expect.arrayContaining(readers));
    expect(chosen.length).toBeLessThan(everyTest.length / 10);
  });

  it.each([
    [
      picture,
      [
        ...[
          'abacoBarbPaintings',
          'coatPortraitBreeds',
          'coatPortraitMigrations.integration',
          'disciplineTackCatalogue',
        ],
        ...['sealskinIsGone.integration', 'silverChampagneShadeNames.integration', 'noWeatherOrStressDoctrine'],
        ...['PageBackground', 'tackImages', 'WorldSpecialistShopPages', 'stallArt', 'StablePlate'],
        ...Array.from({ length: 11 }, (_, n) => `horseCutOuts.part${n + 1}`),
      ],
    ],
    ['frontend/public/images/avatar/stray.webp', ['avatarAssetCheck']],
    ['frontend/public/selection.json', ['noWeatherOrStressDoctrine']],
    [
      model,
      [
        ...['avatarFirewallDoctrine', 'avatarFirewallStructure', 'clothiersPurchaseSeam', 'horseShadeColumnRetired'],
        ...['noWeatherOrStressBounds', 'prismaSchemaDoctrine', 'staffTimeBackClassificationParity'],
      ],
    ],
    ['frontend/src/App.tsx', ['HorsePage']],
    ['frontend/src/nav-items.tsx', ['HorsePage']],
    ['frontend/src/lib/__tests__/horseCutOutChecks.ts', ['horseCutOuts.part1', 'horseCutOuts.part11']],
    [
      'backend/modules/horses/services/birthAppearance.mjs',
      ['birthAppearance', 'birthAppearanceBreeds', 'birthAppearanceStored.integration'],
    ],
    ['frontend/src/lib/http/authErrorMessages.ts', ['userMessage']],
    ['frontend/src/pages/stable/StablePage.tsx', ['ErrorCopy.du71v']],
    ['frontend/src/pages/bridleway-clothiers/ClothiersCounter.tsx', ['WorldSpecialistShopPages']],
    [
      'frontend/src/components/competition/results/ResultsRankings.tsx',
      ['ParadeResultsRibbon', 'CompetitionResultsModal.crests', 'serverErrorMessagesNeverRendered.batch2'],
    ],
    ['frontend/src/components/competition/ConformationEntryModal.tsx', ['serverErrorMessagesNeverRendered.actions2']],
  ])('chooses the tests GitHub once missed for %s', (changed, expected) => {
    expect(select(changed).map(stem)).toEqual(expect.arrayContaining(expected));
  });
});
