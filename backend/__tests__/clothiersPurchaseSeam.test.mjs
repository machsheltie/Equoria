/**
 * The Bridleway Clothiers purchase is a reviewed R6 write-seam file (Equoria-e31ko.4;
 * avatar design draft X-04, X-02, §11 item 21). It is on the reviewed list, its real
 * source passes the seam call-shape rules, and the rules fire on the real source with a
 * planted fault: a write after the grant, a catch that swallows a refusal, and the grant
 * moved out of the transaction. The seam reaches economy through a port the app layer
 * fills from the users barrel (economy may not import users, R1); until it is filled the
 * port refuses every grant. Pure: reads files, no database, and never loads the app, so
 * the port here is unfilled.
 */

import { describe, it, expect } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSeamCallShape, reviewedSeamFiles } from '../../scripts/lib/avatarFirewallSeam.mjs';
import { checkAvatarFirewall } from '../../scripts/lib/avatarFirewall.mjs';
import {
  grantAttireEntryTx as portGrant,
  registerClothiersGrant,
} from '../modules/economy/clothiers/services/clothiersGrantPort.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const relPath = 'backend/modules/economy/clothiers/controllers/clothiersPurchase.mjs';
const source = fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
const check = text => checkSeamCallShape({ source: text, relPath });

const grantEnd = "origin: 'shop',\n        originRef: null,\n      });\n";
const catchEnd = '    return next(error);\n  }\n';

describe('the Clothiers purchase file on the R6 seam list', () => {
  it('is listed, and the whole firewall passes on the real repository', () => {
    expect(reviewedSeamFiles).toContain(relPath);
    expect(checkAvatarFirewall({ repoRoot })).toEqual([]);
  });

  it('passes the seam call-shape rules as written', () => {
    expect(source.includes(grantEnd) && source.includes(catchEnd)).toBe(true);
    expect(check(source)).toEqual([]);
  });

  it('fails when anything but a transaction write follows the grant', () => {
    const found = check(source.replace(grantEnd, `${grantEnd}      remainingMoney = 0;\n`));
    expect(found.join('\n')).toMatch(/an assignment after a grant seam/);
  });

  it('fails when the HTTP catch swallows a refusal instead of passing it on', () => {
    const found = check(source.replace(catchEnd, '    return res.status(500).json({ success: false });\n  }\n'));
    expect(found.join('\n')).toMatch(/a catch around a grant seam transaction must be the HTTP shape/);
  });

  it('fails when the grant is wrapped in its own try', () => {
    const planted = source
      .replace('      await grantAttireEntryTx(tx, {', '      try {\n      await grantAttireEntryTx(tx, {')
      .replace(grantEnd, `${grantEnd}      } catch {}\n`);
    expect(check(planted).join('\n')).toMatch(/may not sit in a try block/);
  });
});

describe('the Clothiers grant port', () => {
  it('is filled by the app layer with the users barrel seam, and the purchase imports the seam from it', () => {
    const routers = fs.readFileSync(path.join(repoRoot, 'backend/app/routers.mjs'), 'utf8');
    expect(routers).toMatch(/import \{ grantAttireEntryTx \} from '\.\.\/modules\/users\/index\.mjs';/);
    expect(routers).toContain('registerClothiersGrant(grantAttireEntryTx);');
    expect(source).toContain("import { grantAttireEntryTx } from '../services/clothiersGrantPort.mjs';");
  });

  it('refuses every grant until it is filled, and refuses to be filled with anything but a function', async () => {
    await expect(portGrant({}, { userId: 'u' })).rejects.toThrow(/grant port is not filled/);
    expect(() => registerClothiersGrant(null)).toThrow(TypeError);
  });
});
