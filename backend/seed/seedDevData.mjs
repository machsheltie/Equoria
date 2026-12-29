/**
 * seedDevData.mjs — Seeds development database with users, breeds, horses, and shows
 * for local frontend testing. Idempotent — skips existing records.
 *
 * Usage: node backend/seed/seedDevData.mjs
 */

// Canonical prisma singleton (repo convention: ONE client, from
// packages/database) — the previous bare `@prisma/client` import stopped
// resolving once the package was no longer hoisted to backend/node_modules.
import prisma from '../../packages/database/prismaClient.mjs';
import { msPerGameYear } from '../constants/time.mjs';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
// Equoria-o7pnn: seeded horses must arrive with a permanent temperament — the
// same breed-weighted generator the register/advanceOnboarding paths use — so
// dev databases never contain NULL-temperament horses.
import {
  assertBreedProfilesLoaded,
  founderAppearanceFields,
  generateGaitScores,
  generateTemperamentWithDefault,
  preloadBreedProfiles,
} from '../modules/horses/index.mjs';
import { creditSystemAccount } from '../modules/economy/index.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, '../.env') });

// ── Breed data ──────────────────────────────────────────────────────────────

// A small sample of breeds for a local dev database (the full roster is
// loaded by `npm run seed:breeds`). Not canonical: owner ruling 2026-10-21.
const BREEDS = [
  {
    name: 'Thoroughbred',
    description: 'Athletic and versatile racing breed known for speed and stamina',
  },
  {
    name: 'Arabian',
    description: 'Ancient breed prized for endurance, intelligence, and refinement',
  },
  {
    name: 'American Saddlebred',
    description: 'Elegant five-gaited show horse with high-stepping action',
  },
  {
    name: 'National Show Horse',
    description: 'Arabian-Saddlebred cross combining showiness and sensitivity',
  },
  {
    name: 'Pony Of The Americas',
    description: 'Gentle, versatile pony breed ideal for youth riders',
  },
  { name: 'Appaloosa', description: 'Versatile breed known for distinctive spotted coat patterns' },
  {
    name: 'Tennessee Walking Horse',
    description: 'Smooth-gaited breed famous for comfortable trail riding',
  },
  { name: 'Andalusian', description: 'Noble Iberian breed excelling in classical dressage' },
  {
    name: 'American Quarter Horse',
    description: 'Steady, versatile breed dominating western disciplines',
  },
  {
    name: 'Walkaloosa',
    description: 'Gaited Appaloosa cross combining spotted patterns with smooth gait',
  },
  {
    name: 'Lusitano',
    description: 'Courageous Iberian breed known for agility and classical movements',
  },
  {
    name: 'American Paint Horse',
    description: 'Colorful stock horse breed excelling in western events',
  },
];

// ── User data ───────────────────────────────────────────────────────────────

const USERS = [
  {
    username: 'player1',
    email: 'player1@equoria.test',
    password: 'Password123!',
    firstName: 'Alex',
    lastName: 'Morgan',
    money: 5000,
    level: 3,
    xp: 450,
    settings: { completedOnboarding: true, onboardingStep: 10 },
  },
  {
    username: 'player2',
    email: 'player2@equoria.test',
    password: 'Password123!',
    firstName: 'Emma',
    lastName: 'Clarke',
    money: 3200,
    level: 2,
    xp: 200,
    settings: { completedOnboarding: true, onboardingStep: 10 },
  },
  {
    username: 'newplayer',
    email: 'newplayer@equoria.test',
    password: 'Password123!',
    firstName: 'Sam',
    lastName: 'Rivera',
    money: 1000,
    level: 1,
    xp: 0,
    settings: { completedOnboarding: false, onboardingStep: 0 },
  },
];

// ── Horse data (assigned to users after creation) ───────────────────────────

function randomStat(min = 20, max = 80) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// Equoria game-year convention: 1 game-year = 7 real days. A horse that is
// `gameYears` old was born gameYears * 7 real days ago — NOT calendar-years ago
// (which the canonical age helper, floor((now - dob) / 7), reads as ~52x older).
function gameYearsAgo(gameYears) {
  return new Date(Date.now() - gameYears * msPerGameYear);
}

const HORSES = [
  // player1's horses
  {
    name: 'Midnight Star',
    sex: 'Mare',
    age: 5,
    breed: 'Thoroughbred',
    userIdx: 0,
  },
  {
    name: 'Golden Thunder',
    sex: 'Stallion',
    age: 4,
    breed: 'Arabian',
    userIdx: 0,
  },
  {
    name: 'Silver Mist',
    sex: 'Mare',
    age: 3,
    breed: 'American Saddlebred',
    userIdx: 0,
  },
  {
    name: 'Eclipse',
    sex: 'Stallion',
    age: 6,
    breed: 'Lusitano',
    userIdx: 0,
  },
  // player2's horses
  {
    name: 'Copper Rose',
    sex: 'Mare',
    age: 4,
    breed: 'Andalusian',
    userIdx: 1,
  },
  {
    name: 'Storm Chaser',
    sex: 'Stallion',
    age: 5,
    breed: 'American Paint Horse',
    userIdx: 1,
  },
  { name: 'Daisy Belle', sex: 'Mare', age: 2, breed: 'Appaloosa', userIdx: 1 },
  // newplayer's starter horse
  {
    name: 'Lucky Clover',
    sex: 'Stallion',
    age: 3,
    breed: 'American Quarter Horse',
    userIdx: 2,
  },
];

// ── Show data ───────────────────────────────────────────────────────────────

function futureDate(daysFromNow) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  return d;
}

// Prizes are derived: 10x the entry fee, escrowed (createEscrowedDevShow).
const SHOWS = [
  {
    name: 'Spring Dressage Classic',
    discipline: 'Dressage',
    levelMin: 1,
    levelMax: 5,
    entryFee: 100,
    runDate: futureDate(3),
  },
  {
    name: 'Moonlight Jump Cup',
    discipline: 'Show Jumping',
    levelMin: 1,
    levelMax: 10,
    entryFee: 200,
    runDate: futureDate(5),
  },
  {
    name: 'Celestial Cross-Country',
    discipline: 'Cross Country',
    levelMin: 2,
    levelMax: 8,
    entryFee: 150,
    runDate: futureDate(7),
  },
  {
    name: 'Starlight Endurance Trail',
    discipline: 'Endurance',
    levelMin: 1,
    levelMax: 5,
    entryFee: 100,
    runDate: futureDate(4),
  },
  {
    name: 'Western Sunset Showdown',
    discipline: 'Western Pleasure',
    levelMin: 1,
    levelMax: 5,
    entryFee: 80,
    runDate: futureDate(6),
  },
];

// ── Seed functions ──────────────────────────────────────────────────────────

async function seedBreeds() {
  console.log('Seeding breeds...');
  const created = [];
  for (const breed of BREEDS) {
    const existing = await prisma.breed.findFirst({ where: { name: breed.name } });
    if (existing) {
      console.log(`  Skip existing breed: ${breed.name}`);
      created.push(existing);
    } else {
      const b = await prisma.breed.create({ data: breed });
      console.log(`  Created breed: ${b.name} (ID: ${b.id})`);
      created.push(b);
    }
  }
  return created;
}

async function seedUsers() {
  console.log('Seeding users...');
  const created = [];
  for (const userData of USERS) {
    const existing = await prisma.user.findFirst({ where: { username: userData.username } });
    if (existing) {
      console.log(`  Skip existing user: ${userData.username}`);
      created.push(existing);
    } else {
      const hashedPassword = await bcrypt.hash(userData.password, 10);
      const u = await prisma.user.create({
        data: {
          username: userData.username,
          email: userData.email,
          password: hashedPassword,
          firstName: userData.firstName,
          lastName: userData.lastName,
          money: userData.money,
          level: userData.level,
          xp: userData.xp,
          settings: userData.settings,
          emailVerified: true,
        },
      });
      console.log(`  Created user: ${u.username} (ID: ${u.id})`);
      created.push(u);
    }
  }
  return created;
}

export async function seedHorses(users, breeds, horses = HORSES) {
  console.log('Seeding horses...');
  const breedMap = {};
  for (const b of breeds) {
    breedMap[b.name] = b.id;
  }

  for (const horseData of horses) {
    const existing = await prisma.horse.findFirst({ where: { name: horseData.name } });
    if (existing) {
      // Re-link breedId in case it was nulled/corrupted by a migration cascade
      const expectedBreedId = breedMap[horseData.breed] ?? null;
      if (existing.breedId !== expectedBreedId) {
        await prisma.horse.update({
          where: { id: existing.id },
          data: { breedId: expectedBreedId },
        });
        console.log(
          `  Updated breed for existing horse: ${horseData.name} → ${horseData.breed} (ID ${expectedBreedId})`,
        );
      } else {
        console.log(`  Skip existing horse: ${horseData.name}`);
      }
      continue;
    }

    const owner = users[horseData.userIdx];
    const breedId = breedMap[horseData.breed] ?? null;
    const h = await prisma.horse.create({
      data: {
        name: horseData.name,
        sex: horseData.sex,
        dateOfBirth: gameYearsAgo(horseData.age),
        breedId,
        userId: owner.id,
        // Equoria-yew2m: genes and coat rolled from the breed, as for any new horse.
        ...(await founderAppearanceFields(prisma, { breedId, sex: horseData.sex })),
        // Equoria-o7pnn: permanent breed-weighted temperament, assigned once at
        // creation (mirrors authController register/advanceOnboarding). Only set
        // here on create — never overwritten for an existing horse above.
        temperament: generateTemperamentWithDefault(horseData.breed),
        gaitScores: generateGaitScores(horseData.breed),
        age: horseData.age,
        // Randomized stats
        speed: randomStat(),
        stamina: randomStat(),
        agility: randomStat(),
        precision: randomStat(),
        strength: randomStat(),
        intelligence: randomStat(),
        balance: randomStat(),
        flexibility: randomStat(),
        obedience: randomStat(),
        focus: randomStat(),
        // Defaults
        healthStatus: 'Excellent',
        bondScore: randomStat(10, 60),
        totalEarnings: horseData.userIdx === 2 ? 0 : randomStat(0, 2000),
        horseXp: horseData.userIdx === 2 ? 0 : randomStat(0, 500),
        lastFedDate: new Date(),
        lastVettedDate: new Date(),
      },
    });
    console.log(`  Created horse: ${h.name} (ID: ${h.id}) → owner: ${owner.username}`);
  }
}

/**
 * Create one dev show funded like a hosted show (Equoria-law5w): a show pays
 * prizes only from escrow (owner ruling q52), so the prize is 10x the entry fee
 * (owner ruling 2026-10-23) and SystemAccount[showEscrow] is credited by it in
 * the same transaction that writes Show.prizeEscrow. A seed has no host to
 * debit, so the prize enters the economy here. Any `prize` in showData is ignored.
 */
export async function createEscrowedDevShow(showData) {
  const prize = showData.entryFee * 10;
  return prisma.$transaction(async tx => {
    if (prize > 0) {
      await creditSystemAccount(tx, 'showEscrow', prize, {
        category: 'showCreatePrizeEscrow',
        description: `Prize escrow for seeded show "${showData.name}"`,
      });
    }
    // Entries close when the show runs, as createShow sets it; an undated show
    // could never be entered (owner ruling 2026-10-05/07/12: undated shows refuse entry (Equoria-576c0 B10)).
    return tx.show.create({
      data: {
        ...showData,
        prize,
        prizeEscrow: prize,
        feeEscrow: 0,
        closeDate: showData.closeDate ?? showData.runDate,
      },
    });
  });
}

async function seedShows() {
  console.log('Seeding shows...');
  for (const showData of SHOWS) {
    const existing = await prisma.show.findFirst({ where: { name: showData.name } });
    if (existing) {
      console.log(`  Skip existing show: ${showData.name}`);
      continue;
    }
    const s = await createEscrowedDevShow(showData);
    console.log(`  Created show: ${s.name} (ID: ${s.id})`);
  }
}

// ── Main ────────────────────────────────────────────────────────────────────

async function main() {
  console.log('=== Equoria Dev Data Seed ===\n');

  try {
    // seedHorses generates gait scores and temperaments from the breed profile
    // cache, which nothing fills outside the server (Equoria-cfg6q). Load it
    // before the first write and stop if the database has no usable profiles:
    // run `npm run seed:breeds` first.
    assertBreedProfilesLoaded(await preloadBreedProfiles(prisma));
    const breeds = await seedBreeds();
    const users = await seedUsers();
    await seedHorses(users, breeds);
    await seedShows();

    console.log('\n=== Seed complete! ===');
    console.log('\nTest accounts (password: Password123!):');
    console.log('  player1@equoria.test  — 4 horses, level 3');
    console.log('  player2@equoria.test  — 3 horses, level 2');
    console.log('  newplayer@equoria.test — 1 horse, new player (onboarding)');
  } catch (err) {
    console.error('Seed failed:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

// Equoria-xrbog: main-module guard. main() -> seedUsers/seedHorses/seedShows
// create test users, horses, and shows — must NOT run on bare import (e.g. a
// parse-check `node -e "import('./seedDevData.mjs')"`). `__filename` is already
// fileURLToPath(import.meta.url) (defined above), which decodes to the native
// `C:\path` that process.argv[1] already is — Windows-correct. The
// CONTRIBUTING.md `file://${argv}` string form is broken on Windows (two-slash
// vs Node's three-slash file:/// URL).
if (process.argv[1] && __filename === process.argv[1]) {
  main();
}
