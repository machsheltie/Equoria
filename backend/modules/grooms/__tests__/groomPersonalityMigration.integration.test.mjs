import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { guardTestDatabase } from '../../../tests/config/testDatabaseGuard.mjs';

const migration = readFileSync(
  new URL(
    '../../../../packages/database/prisma/migrations/20261204130000_canonical_groom_personality/migration.sql',
    import.meta.url,
  ),
  'utf8',
);

describe('canonical groom personality migration', () => {
  let db;

  beforeEach(async () => {
    guardTestDatabase();
    db = new Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();

    // These session-local tables shadow the real tables. The migration commits
    // its own transaction, so test fixtures must stay isolated after COMMIT.
    await db.query(`
      CREATE TEMP TABLE "grooms" (
        id integer PRIMARY KEY,
        personality text NOT NULL,
        "epigeneticInfluenceType" text
      );
      CREATE TEMP TABLE "groom_assignments" (
        "groomId" integer REFERENCES "grooms"(id),
        "horseId" integer
      );
      CREATE TEMP TABLE "staff_marketplace_state" (
        "staffType" text,
        offers jsonb
      );

      INSERT INTO "grooms" VALUES
        (1, 'gentle', 'energetic'), (2, 'energetic', 'calm'),
        (3, 'patient', 'balanced'), (4, 'strict', 'balanced'),
        (5, 'Calm', 'energetic'), (6, 'methodical', 'balanced'),
        (7, 'Strict', 'calm'), (8, 'firm', 'gentle');
      INSERT INTO "groom_assignments" VALUES (5, 501), (6, 601), (8, 801);
      INSERT INTO "staff_marketplace_state" VALUES
        ('groom', '[
          {"marketplaceId":"a","personality":"calm","weeklyFee":100},
          {"marketplaceId":"b","personality":"confident","weeklyFee":100},
          {"marketplaceId":"c","personality":"Methodical","weeklyFee":200},
          {"marketplaceId":"d","personality":"strict","weeklyFee":300},
          {"marketplaceId":"f","personality":"Firm","weeklyFee":400}
        ]'),
        ('rider', '[{"marketplaceId":"e","personality":"methodical"}]');
    `);
  });

  afterEach(async () => {
    await db?.end();
  });

  it('preserves grooms, assignments, and valid cached offers while enforcing Set A', async () => {
    await db.query(migration);

    const grooms = await db.query('SELECT * FROM grooms ORDER BY id');
    expect(grooms.rows).toEqual([
      { id: 1, personality: 'gentle' },
      { id: 2, personality: 'energetic' },
      { id: 3, personality: 'patient' },
      { id: 4, personality: 'strict' },
      { id: 5, personality: 'gentle' },
      { id: 6, personality: 'patient' },
      { id: 7, personality: 'strict' },
      { id: 8, personality: 'strict' },
    ]);
    const assignments = await db.query('SELECT * FROM groom_assignments ORDER BY "groomId"');
    expect(assignments.rows).toEqual([
      { groomId: 5, horseId: 501 },
      { groomId: 6, horseId: 601 },
      { groomId: 8, horseId: 801 },
    ]);
    const cache = await db.query('SELECT * FROM staff_marketplace_state ORDER BY "staffType"');
    expect(cache.rows).toEqual([
      {
        staffType: 'groom',
        offers: [
          { marketplaceId: 'a', personality: 'gentle', weeklyFee: 100 },
          { marketplaceId: 'c', personality: 'patient', weeklyFee: 200 },
          { marketplaceId: 'd', personality: 'strict', weeklyFee: 300 },
          { marketplaceId: 'f', personality: 'strict', weeklyFee: 400 },
        ],
      },
      { staffType: 'rider', offers: [{ marketplaceId: 'e', personality: 'methodical' }] },
    ]);
    await expect(db.query("INSERT INTO grooms VALUES (9, 'firm')")).rejects.toMatchObject({
      constraint: 'grooms_personality_check',
    });
  });

  it('keeps every original row and offer when an unknown persisted personality blocks migration', async () => {
    await db.query("INSERT INTO grooms VALUES (9, 'confident', 'balanced')");
    await expect(db.query(migration)).rejects.toMatchObject({
      constraint: 'grooms_personality_check',
    });
    await db.query('ROLLBACK');

    const grooms = await db.query('SELECT * FROM grooms WHERE id IN (5, 8, 9) ORDER BY id');
    expect(grooms.rows).toEqual([
      { id: 5, personality: 'Calm', epigeneticInfluenceType: 'energetic' },
      { id: 8, personality: 'firm', epigeneticInfluenceType: 'gentle' },
      { id: 9, personality: 'confident', epigeneticInfluenceType: 'balanced' },
    ]);
    const cache = await db.query('SELECT offers FROM staff_marketplace_state WHERE "staffType" = $1', ['groom']);
    expect(cache.rows[0].offers).toHaveLength(5);
  });
});
