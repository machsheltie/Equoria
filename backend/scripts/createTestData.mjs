/**
 * Create test data for API testing
 */

import prisma from '../../packages/database/prismaClient.mjs';
import { fileURLToPath } from 'node:url';
// Equoria-o7pnn: test-data horses must arrive with a permanent breed-weighted
// temperament so dev databases never contain NULL-temperament horses (mirrors
// the register/advanceOnboarding creation paths).
import {
  assertBreedProfilesLoaded,
  founderAppearanceFields,
  generateGaitScores,
  generateTemperamentWithDefault,
  preloadBreedProfiles,
} from '../modules/horses/index.mjs';
import { birthDateForAge } from '../utils/horseAge.mjs';

export async function createTestData() {
  try {
    console.log('🧪 Creating test data...');

    // Gait and temperament generation read the breed profile cache, which nothing
    // fills outside the server (Equoria-cfg6q). Load it before the first write and
    // stop if the database has no profiles: run `npm run seed:breeds` first.
    assertBreedProfilesLoaded(await preloadBreedProfiles(prisma));

    // 1. Create test user
    console.log('Creating test user...');
    const testUser = await prisma.user.create({
      data: {
        username: 'testuser',
        email: 'test@example.com',
        password: 'hashedpassword123',
        firstName: 'Test',
        lastName: 'User',
        money: 10000,
        xp: 100,
        level: 5,
      },
    });
    console.log(`✅ Created user: ${testUser.username} (ID: ${testUser.id})`);

    // 2. Get first breed
    const breed = await prisma.breed.findFirst({ orderBy: { id: 'asc' } });
    console.log(`✅ Using breed: ${breed.name} (ID: ${breed.id})`);

    // 3. Create test horses of different ages
    console.log('Creating test horses...');

    const foal = await prisma.horse.create({
      data: {
        name: 'Test Foal',
        sex: 'filly',
        dateOfBirth: birthDateForAge(1), // 1 game-year = 7 real days
        breedId: breed.id,
        userId: testUser.id,
        // Equoria-yew2m: genes and coat rolled from the breed, as for any new horse.
        ...(await founderAppearanceFields(prisma, { breedId: breed.id, sex: 'filly' })),
        // Equoria-o7pnn: permanent breed-weighted temperament, assigned once.
        temperament: generateTemperamentWithDefault(breed.name),
        gaitScores: generateGaitScores(breed.name),
        speed: 50,
        stamina: 45,
        strength: 40,
        focus: 55,
        agility: 60,
        age: 1, // Equoria-9llg/3i1r: horse.age is game-years post Equoria-son6
        lastGroomed: null,
        daysGroomedInARow: 0,
      },
    });
    console.log(`✅ Created foal: ${foal.name} (ID: ${foal.id}, Age: ${foal.age} game-years)`);

    const youngHorse = await prisma.horse.create({
      data: {
        name: 'Test Young Horse',
        sex: 'colt',
        dateOfBirth: birthDateForAge(2), // 2 game-years = 14 real days
        breedId: breed.id,
        userId: testUser.id,
        // Equoria-yew2m: genes and coat rolled from the breed, as for any new horse.
        ...(await founderAppearanceFields(prisma, { breedId: breed.id, sex: 'colt' })),
        // Equoria-o7pnn: permanent breed-weighted temperament, assigned once.
        temperament: generateTemperamentWithDefault(breed.name),
        gaitScores: generateGaitScores(breed.name),
        speed: 60,
        stamina: 55,
        strength: 50,
        focus: 65,
        agility: 70,
        age: 2, // game-years
        lastGroomed: null,
        daysGroomedInARow: 0,
      },
    });
    console.log(
      `✅ Created young horse: ${youngHorse.name} (ID: ${youngHorse.id}, Age: ${youngHorse.age} game-years)`,
    );

    const adultHorse = await prisma.horse.create({
      data: {
        name: 'Test Adult Horse',
        sex: 'stallion',
        dateOfBirth: birthDateForAge(4), // 4 game-years = 28 real days
        breedId: breed.id,
        userId: testUser.id,
        // Equoria-yew2m: genes and coat rolled from the breed, as for any new horse.
        ...(await founderAppearanceFields(prisma, { breedId: breed.id, sex: 'stallion' })),
        // Equoria-o7pnn: permanent breed-weighted temperament, assigned once.
        temperament: generateTemperamentWithDefault(breed.name),
        gaitScores: generateGaitScores(breed.name),
        speed: 80,
        stamina: 75,
        strength: 70,
        focus: 85,
        agility: 90,
        age: 4, // game-years
        lastGroomed: null,
        daysGroomedInARow: 0,
      },
    });
    console.log(
      `✅ Created adult horse: ${adultHorse.name} (ID: ${adultHorse.id}, Age: ${adultHorse.age} game-years)`,
    );

    // 4. Create test grooms
    console.log('Creating test grooms...');

    const foalCareGroom = await prisma.groom.create({
      data: {
        name: 'Sarah Johnson',
        experience: 8,
        personality: 'gentle',
        sessionRate: 25.0,
        bio: 'Known for a gentle approach around young horses',
        availability: { weekdays: true, weekends: true },
        userId: testUser.id,
        isActive: true,
      },
    });
    console.log(
      `✅ Created groom: ${foalCareGroom.name} (ID: ${foalCareGroom.id}, ${foalCareGroom.starLevel})`,
    );

    const generalGroom = await prisma.groom.create({
      data: {
        name: 'Mike Thompson',
        experience: 5,
        personality: 'energetic',
        sessionRate: 18.0,
        bio: 'Brings energy and a steady routine to the stable',
        availability: { weekdays: true, weekends: false },
        userId: testUser.id,
        isActive: true,
      },
    });
    console.log(
      `✅ Created groom: ${generalGroom.name} (ID: ${generalGroom.id}, ${generalGroom.starLevel})`,
    );

    // 5. Summary
    console.log('\n🎯 TEST DATA CREATED SUCCESSFULLY!');
    console.log('=====================================');
    console.log(`👤 User: ${testUser.username} (ID: ${testUser.id})`);
    console.log(
      `🐎 Horses: ${foal.name} (${foal.id}), ${youngHorse.name} (${youngHorse.id}), ${adultHorse.name} (${adultHorse.id})`,
    );
    console.log(
      `👨‍💼 Grooms: ${foalCareGroom.name} (${foalCareGroom.id}), ${generalGroom.name} (${generalGroom.id})`,
    );
    console.log('\n✅ Ready for API testing!');

    return {
      user: testUser,
      horses: [foal, youngHorse, adultHorse],
      grooms: [foalCareGroom, generalGroom],
    };
  } catch (error) {
    console.error('❌ Error creating test data:', error.message);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Equoria-5z0if: main-module guard. createTestData() inserts test users +
// horses + grooms into the canonical DB — must NOT run on bare import.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  createTestData().catch(console.error);
}
