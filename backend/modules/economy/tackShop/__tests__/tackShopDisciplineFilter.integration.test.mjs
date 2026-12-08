/**
 * tackShopDisciplineFilter.integration.test.mjs (Equoria-szhht)
 *
 * The Tack Shop's discipline filter lists an item only under the disciplines
 * where it counts. Each shop item carries `countsIn`, the disciplines where it
 * adds show points, derived from the one tack scoring rule (owner rulings
 * 2026-10-23 and 2026-12-08): Basic Halters, the Show Halter and the Show Lead
 * Rope count only in Conformation Shows (Q-DESK-530, Q-DESK-531 B); the All
 * Purpose Saddle adds nothing in the four driving disciplines and the All
 * Purpose Harness counts in driving only (Q-DESK-529 C). Tack that does not
 * score yet counts nowhere. US spelling (owner ruling 2026-10-28).
 *
 * Real DB, real route via supertest, scoped fixture user.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { DISCIPLINES } from '../../../../constants/schema.mjs';

const ORIGIN = 'http://localhost:3000';
const cleanup = createCleanupTracker();
const drivingDisciplines = ['Combined Driving', 'Fine Harness', 'Harness Racing', 'Pleasure Driving'];
const everyDiscipline = Object.values(DISCIPLINES);

let user;
let byId;

beforeAll(async () => {
  const tag = randomBytes(8).toString('hex');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `tackfilter-${tag}@test.com`,
      username: `tackfilter${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Shop',
      lastName: 'Filter',
      money: 0,
    },
  });
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const res = await request(app)
    .get('/api/v1/tack-shop/inventory')
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  byId = Object.fromEntries(res.body.data.items.map(item => [item.id, item]));
}, 30000);

afterAll(() => cleanup.run(), 30000);

describe('each shop item says where it counts (countsIn)', () => {
  it('every Basic Halter, the Show Halter and the Show Lead Rope count only in Conformation Shows', () => {
    for (const id of ['leather-halter', 'foal-halter', 'show-halter', 'show-lead-rope']) {
      expect(byId[id].countsIn).toEqual(['Conformation']);
    }
  });

  it('the All Purpose Saddle counts in every ridden discipline and in no driving discipline', () => {
    const countsIn = byId['all-purpose-saddle'].countsIn;
    expect(countsIn).toEqual(everyDiscipline.filter(d => !drivingDisciplines.includes(d)));
    for (const driving of drivingDisciplines) {
      expect(countsIn).not.toContain(driving);
    }
    expect(countsIn).not.toContain('Conformation');
  });

  it('the All Purpose Harness counts in the four driving disciplines only', () => {
    expect(byId['all-purpose-harness'].countsIn).toEqual(drivingDisciplines);
  });

  it('the All Purpose Bridle counts in all 24 disciplines, driving included', () => {
    expect(byId['all-purpose-bridle'].countsIn).toEqual(everyDiscipline);
    expect(everyDiscipline).toHaveLength(24);
  });

  it('discipline tack counts in its own discipline only', () => {
    expect(byId['dressage-saddle'].countsIn).toEqual(['Dressage']);
    expect(byId['dressage-bridle'].countsIn).toEqual(['Dressage']);
    expect(byId['fine-harness'].countsIn).toEqual(['Fine Harness']);
  });

  it('Coming soon tack and decorations count nowhere', () => {
    for (const id of ['basic-saddle-pad', 'memory-foam-pad', 'polo-wraps', 'surcingle', 'show-ribbon']) {
      expect(byId[id].countsIn).toEqual([]);
    }
  });

  it('under Dressage the filter finds no halter, lead rope or harness', () => {
    const dressage = Object.values(byId).filter(item => item.countsIn.includes('Dressage'));
    expect(dressage.map(item => item.id).sort()).toEqual(
      ['all-purpose-bridle', 'all-purpose-saddle', 'dressage-bridle', 'dressage-saddle'].sort(),
    );
  });

  it('under a driving discipline the filter finds the harnesses and the All Purpose Bridle, not the saddle', () => {
    const fineHarness = Object.values(byId).filter(item => item.countsIn.includes('Fine Harness'));
    expect(fineHarness.map(item => item.id).sort()).toEqual(
      ['all-purpose-bridle', 'all-purpose-harness', 'fine-harness', 'fine-harness-bridle'].sort(),
    );
  });
});

describe('US spelling (owner ruling 2026-10-28)', () => {
  it('the Foal Halter says desensitization', () => {
    expect(byId['foal-halter'].description).toContain('desensitization');
    expect(byId['foal-halter'].description).not.toMatch(/desensitis/i);
  });
});
