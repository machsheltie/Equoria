/**
 * Equoria-e31ko.1 (slice 3): rule R6, the avatar firewall (design draft X-02), fires on one
 * planted violation per rule in a temporary tree, passes the clean tree and the real
 * repository. Real files, no mocks.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkAvatarFirewall, splitSqlStatements, stripComments } from '../../scripts/lib/avatarFirewall.mjs';
import {
  grantAttireEntryTx as portGrant,
  registerClothiersGrant,
} from '../modules/economy/clothiers/services/clothiersGrantPort.mjs';

const realRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// The real migration is the pinned text: the check must accept exactly what B3 declared.
const pinnedMigration = fs
  .readFileSync(
    path.join(
      realRoot,
      'packages/database/prisma/migrations/20261211145000_user_avatar_and_attire_entries/migration.sql',
    ),
    'utf8',
  )
  .replace(/\r\n/g, '\n');

const schemaText = extra => `model User {
  id String @id
  attireEntries AttireEntry[]
}

model AttireEntry {
  id String @id
  userId String
  user User @relation(fields: [userId], references: [id])
}
${extra}`;

const cleanTree = {
  'backend/modules/horses/index.mjs': "export { scoreHorse } from './services/score.mjs';\n",
  'backend/modules/horses/services/score.mjs': 'export const scoreHorse = horse => horse.points;\n',
  'backend/modules/economy/index.mjs': "export { quote } from './services/shop.mjs';\n",
  'backend/modules/economy/services/shop.mjs':
    "import { getUser } from '../../users/index.mjs';\nexport const quote = () => getUser();\n",
  'backend/modules/users/index.mjs':
    "export { grantAttireEntryTx } from './services/attireEntryService.mjs';\nexport { getUser } from './services/userService.mjs';\nexport { toPublicAvatar } from './rules/avatarPublicView.mjs';\n",
  'backend/modules/users/services/attireEntryService.mjs':
    'export const grantAttireEntryTx = tx => tx.attireEntry.create({});\n',
  'backend/modules/users/services/userService.mjs': 'export const getUser = () => ({});\n',
  'backend/modules/users/rules/avatarPublicView.mjs': 'export const toPublicAvatar = a => a;\n',
  'backend/modules/admin/index.mjs': "export { listAdmins } from './services/admins.mjs';\n",
  'backend/modules/admin/services/admins.mjs': 'export const listAdmins = () => [];\n',
  'packages/database/prisma/schema.prisma': 'generator client {}\n',
  'packages/database/prisma/models/identity.prisma': schemaText(''),
  'packages/database/prisma/migrations/20261211145000_x/migration.sql': pinnedMigration,
};

let root;

function put(rel, content) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

// Planted trees carry no reviewed seam file; the real list (X-04's Clothiers file) is checked
// against the real repository below.
const run = () => checkAvatarFirewall({ repoRoot: root, seamFiles: [] });
const plant = files => {
  for (const [rel, content] of Object.entries(files)) {
    put(rel, content);
  }
  return run();
};

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'equoria-r6-'));
  for (const [rel, content] of Object.entries(cleanTree)) {
    put(rel, content);
  }
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('R6 walk from the forbidden domains', () => {
  it('passes the clean tree, including a non-cosmetic import through the users barrel', () => {
    expect(run()).toEqual([]);
  });

  it('fails a barrel import of a cosmetic export', () => {
    const v = plant({
      'backend/modules/horses/services/score.mjs':
        "import { toPublicAvatar } from '../../users/index.mjs';\nexport const scoreHorse = h => toPublicAvatar(h);\n",
    });
    expect(v.some(line => /horses\/services\/score\.mjs.*avatarPublicView\.mjs/.test(line))).toBe(true);
  });

  it('fails a deep path into a cosmetic file', () => {
    const v = plant({
      'backend/modules/economy/services/shop.mjs':
        "import { toPublicAvatar } from '../../users/rules/avatarPublicView.mjs';\nexport const quote = toPublicAvatar;\n",
    });
    expect(v.some(line => /economy\/services\/shop\.mjs.*avatarPublicView\.mjs/.test(line))).toBe(true);
  });

  it('fails a namespace import of the users barrel', () => {
    const v = plant({
      'backend/modules/horses/services/score.mjs':
        "import * as users from '../../users/index.mjs';\nexport const scoreHorse = users.getUser;\n",
    });
    expect(v.some(line => /horses\/services\/score\.mjs.*reaches the cosmetic file/.test(line))).toBe(true);
  });

  it('fails a shared-layer re-export of a cosmetic file', () => {
    const v = plant({
      'backend/utils/shim.mjs': "export * from '../modules/users/rules/avatarPublicView.mjs';\n",
      'backend/modules/horses/services/score.mjs':
        "import { toPublicAvatar } from '../../../utils/shim.mjs';\nexport const scoreHorse = toPublicAvatar;\n",
    });
    expect(v.some(line => /horses\/services\/score\.mjs.*avatarPublicView\.mjs/.test(line))).toBe(true);
  });

  it('fails a non-literal dynamic import in a forbidden-domain file', () => {
    const v = plant({
      'backend/modules/horses/services/score.mjs': 'export const load = name => import(`./${name}.mjs`);\n',
    });
    expect(v.some(line => /horses\/services\/score\.mjs.*non-literal dynamic import/.test(line))).toBe(true);
  });

  it('does not walk a protected name used by a non-forbidden module', () => {
    expect(
      plant({
        'backend/modules/admin/services/admins.mjs':
          "import { toPublicAvatar } from '../../users/index.mjs';\nexport const listAdmins = () => toPublicAvatar({});\n",
      }),
    ).toEqual([]);
  });
});

describe('R6 reviewed wardrobe grant references', () => {
  const shop = 'backend/modules/economy/services/shop.mjs';

  it.each([
    [
      'the users barrel',
      "import { getUser, grantAttireEntryTx } from '../../users/index.mjs';\nexport const quote = async tx => { await grantAttireEntryTx(tx, {}); return getUser(); };\n",
    ],
    [
      'the direct path',
      "import { grantAttireEntryTx } from '../../users/services/attireEntryService.mjs';\nexport const quote = tx => grantAttireEntryTx(tx, {});\n",
    ],
    [
      'the Clothiers port under a renamed import',
      "import { grantAttireEntryTx as grant } from '../clothiers/services/clothiersGrantPort.mjs';\nexport const quote = tx => grant(tx, {});\n",
    ],
    ['a renamed re-export', "export { grantAttireEntryTx as quote } from '../../users/index.mjs';\n"],
  ])('rejects an unlisted shop referencing the grant through %s', (_label, source) => {
    const v = plant({
      'backend/modules/economy/clothiers/services/clothiersGrantPort.mjs':
        'export const grantAttireEntryTx = () => {};\n',
      [shop]: source,
    });
    expect(v).toContain(`R6 ${shop}:1 grantAttireEntryTx may only be named in a reviewed wardrobe grant file`);
  });

  it('rejects a registration reference outside the forbidden domains', () => {
    const file = 'backend/app/other.mjs';
    expect(plant({ [file]: "import { registerClothiersGrant } from '../modules/economy/index.mjs';\n" })).toContain(
      `R6 ${file}:1 registerClothiersGrant may only be named in a reviewed wardrobe grant file`,
    );
  });

  it('allows comments, longer identifiers and test files to name the grant', () => {
    expect(
      plant({
        'backend/app/other.mjs':
          '// grantAttireEntryTx and registerClothiersGrant\nexport const registerClothiersGrantAgain = 1;\n',
        'backend/app/__tests__/other.test.mjs': 'export const grantAttireEntryTx = () => {};\n',
      }),
    ).toEqual([]);
  });

  it('keeps the first registered grant when another function is refused', async () => {
    const pieces = [];
    const piece = { userId: 'u', itemId: 'coat', color: 'black', origin: 'shop', originRef: null };
    const grant = (tx, value) => tx.push(value);
    registerClothiersGrant(grant);
    expect(() => registerClothiersGrant(grant)).not.toThrow();
    expect(() => registerClothiersGrant(() => {})).toThrow(/already filled/);
    await expect(portGrant(pieces, piece)).resolves.toBeUndefined();
    expect(pieces).toEqual([piece]);
  });
});

describe('R6 token rule', () => {
  it('fails the word in code or a string of a forbidden-domain file, not in a comment', () => {
    expect(
      plant({
        'backend/modules/horses/services/score.mjs': '// the avatar never counts\nexport const scoreHorse = 1;\n',
      }),
    ).toEqual([]);
    expect(
      plant({ 'backend/modules/horses/services/score.mjs': 'export const avatarBonus = 1;\n' }).some(l =>
        /score\.mjs:1 reserved cosmetic word "avatar"/.test(l),
      ),
    ).toBe(true);
    expect(
      plant({ 'backend/modules/horses/services/score.mjs': "export const label = 'Attire';\n" }).some(l =>
        /reserved cosmetic word "Attire"/.test(l),
      ),
    ).toBe(true);
  });

  it('finds the word inside a nested template expression and after a regex with a quote', () => {
    const v = plant({
      'backend/modules/horses/services/score.mjs':
        "const re = /[\"'`]/;\nexport const scoreHorse = h => `a${h ? `b${'avatar'}` : ''}`;\n",
    });
    expect(v.some(l => /score\.mjs:2 reserved cosmetic word "avatar"/.test(l))).toBe(true);
  });

  it('fails a shared-layer file the walk visits and ignores one it does not', () => {
    expect(plant({ 'backend/utils/unrelated.mjs': 'export const avatarThing = 1;\n' })).toEqual([]);
    const v = plant({
      'backend/utils/helper.mjs': 'export const attireHelper = 1;\n',
      'backend/modules/horses/services/score.mjs':
        "import { attireHelper } from '../../../utils/helper.mjs';\nexport const scoreHorse = 1;\n",
    });
    expect(v.some(l => /utils\/helper\.mjs:1 reserved cosmetic word "attire"/.test(l))).toBe(true);
  });

  it('holds the pinned schema-column exception to its one file', () => {
    expect(
      plant({
        'backend/modules/staff/index.mjs': "export { classes } from './services/timeBackClassification.mjs';\n",
        'backend/modules/staff/services/timeBackClassification.mjs':
          "export const classes = ['AttireEntry.createdAt'];\n",
      }),
    ).toEqual([]);
    const v = plant({
      'backend/modules/staff/services/other.mjs': "export const classes = ['AttireEntry.createdAt'];\n",
    });
    expect(v.some(l => /staff\/services\/other\.mjs/.test(l))).toBe(true);
  });

  it('fails closed on a file it cannot read', () => {
    const v = plant({ 'backend/modules/horses/services/score.mjs': 'export const s = `unterminated;\n' });
    expect(v.some(l => /score\.mjs:1 cannot be read/.test(l))).toBe(true);
  });
});

describe('R6 wardrobe table and relation', () => {
  it('fails attireEntr or attire_entries in any non-protected production file', () => {
    const v = plant({
      'backend/modules/admin/services/admins.mjs': 'export const n = tx => tx.attireEntry.count();\n',
      'backend/scripts/dump.mjs': "export const sql = 'select * from attire_entries';\n",
    });
    expect(v.some(l => /admin\/services\/admins\.mjs:1 the wardrobe table/.test(l))).toBe(true);
    expect(v.some(l => /scripts\/dump\.mjs:1 the wardrobe table/.test(l))).toBe(true);
  });

  it('allows the word in a protected file, a test file and a comment', () => {
    expect(
      plant({
        'backend/modules/users/services/attireOther.mjs': 'export const n = tx => tx.attireEntry.count();\n',
        'backend/modules/admin/__tests__/x.test.mjs': 'export const n = tx => tx.attireEntry.count();\n',
        'backend/modules/admin/services/admins.mjs':
          '// attireEntries are read elsewhere\nexport const listAdmins = () => [];\n',
      }),
    ).toEqual([]);
  });

  it('fails a nested relation include by name', () => {
    const v = plant({
      'backend/modules/economy/services/shop.mjs': 'export const q = { include: { attireEntries: true } };\n',
    });
    expect(v.some(l => /economy\/services\/shop\.mjs:1/.test(l))).toBe(true);
  });
});

describe('R6 protected family is .mjs only', () => {
  it.each([
    'backend/modules/users/rules/avatarEffects.json',
    'backend/modules/users/rules/attireRules.js',
    'backend/data/AVATARdata.cjs',
  ])('fails %s', file => {
    const v = plant({ [file]: '{}\n' });
    expect(v.some(l => l.includes(file) && /must be a \.mjs module/.test(l))).toBe(true);
  });
});

describe('R6 never reads generated directories (Equoria-8eloy)', () => {
  // CI keeps Jest's transform cache inside backend/ (backend/.jest-cache/jest-transform-cache-*/..),
  // where a cached avatarSaveService.mjs becomes an extensionless `avatarSaveService_<hash>` file
  // and its source map. Those are build output, not the repository's files.
  it.each([
    'backend/.jest-cache/jest-transform-cache-abc/d1/avatarSaveService_0123abcd',
    'backend/.jest-cache/jest-transform-cache-abc/d1/avatarSaveService_0123abcd.map',
    'backend/coverage/lcov-report/avatarSaveService.mjs.html',
    'backend/test-results/attireRules.json',
    'backend/node_modules/some-package/avatarHelper.js',
  ])('ignores %s', file => {
    expect(plant({ [file]: '{}\n' })).toEqual([]);
  });

  it('still fails a protected file in an ordinary backend folder', () => {
    const file = 'backend/data/avatarEffects.json';
    expect(plant({ [file]: '{}\n' }).some(l => l.includes(file) && /must be a \.mjs module/.test(l))).toBe(true);
  });
});

describe('R6 schema rule', () => {
  it('passes the one relation and fails every other field of that type', () => {
    expect(run()).toEqual([]);
    for (const extra of [
      'model Other {\n  id String @id\n  entry AttireEntry?\n}\n',
      'model Other {\n  id String @id\n  entries AttireEntry[]\n}\n',
    ]) {
      const v = plant({ 'packages/database/prisma/models/identity.prisma': schemaText(extra) });
      expect(v.some(l => /prisma\/.*only field of type AttireEntry/.test(l))).toBe(true);
    }
    const second = plant({
      'packages/database/prisma/models/identity.prisma': schemaText('').replace(
        'attireEntries AttireEntry[]',
        'attireEntries AttireEntry[]\n  wardrobe AttireEntry[]',
      ),
    });
    expect(second.some(l => /only field of type AttireEntry/.test(l))).toBe(true);
    const missing = plant({
      'packages/database/prisma/models/identity.prisma': schemaText('').replace('  attireEntries AttireEntry[]\n', ''),
    });
    expect(missing.some(l => /only field of type AttireEntry/.test(l))).toBe(true);
  });
});

describe('R6 migration rule', () => {
  const migrationPath = 'packages/database/prisma/migrations/20270101000000_y/migration.sql';

  it('fails a view over the wardrobe table and a token in a procedural body', () => {
    const view = plant({ [migrationPath]: 'CREATE VIEW "owned" AS SELECT * FROM "attire_entries";\n' });
    expect(view.some(l => /20270101000000_y\/migration\.sql:1/.test(l))).toBe(true);
    const body = plant({
      [migrationPath]: 'DO $$ BEGIN\n  -- avatar\n  PERFORM 1;\nEND $$;\n',
    });
    expect(body.some(l => /20270101000000_y\/migration\.sql:1/.test(l))).toBe(true);
  });

  it('fails a copy of the avatar column and a changed pinned statement', () => {
    expect(
      plant({ [migrationPath]: 'UPDATE "Horse" SET "x" = (SELECT "avatar" FROM "User" LIMIT 1);\n' }).length,
    ).toBeGreaterThan(0);
    const changed = plant({
      'packages/database/prisma/migrations/20261211145000_x/migration.sql': pinnedMigration.replace(
        'ADD COLUMN "avatar" JSONB',
        'ADD COLUMN "avatar" JSONB DEFAULT \'{}\'',
      ),
    });
    expect(changed.length).toBeGreaterThan(0);
  });

  it('ignores a top-level comment that names the word', () => {
    expect(plant({ [migrationPath]: '-- nothing about avatar here\nSELECT 1;\n' })).toEqual([]);
  });

  it('splits statements outside quotes and dollar quotes', () => {
    const parts = splitSqlStatements("SELECT 'a;b';\nDO $x$ BEGIN PERFORM 1; END $x$;\nSELECT 2;");
    expect(parts.map(p => p.normalized)).toEqual(["SELECT 'a;b'", 'DO $x$ BEGIN PERFORM 1; END $x$', 'SELECT 2']);
  });
});

describe('comment stripping', () => {
  it('keeps line numbers and strings, drops comments', () => {
    const out = stripComments("// ZZtop\n/* YYtop\n XXtop */ const x = '// not a comment';\n");
    expect(out.split('\n')).toHaveLength(4);
    expect(out).toContain("'// not a comment'");
    expect(out).not.toMatch(/ZZtop|YYtop|XXtop/);
  });
});

describe('the real repository', () => {
  it('passes R6', () => {
    expect(checkAvatarFirewall({ repoRoot: realRoot })).toEqual([]);
  });
});
