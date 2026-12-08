/**
 * Trainer Marketplace Service
 * Handles generation of available trainers for hire.
 *
 * Trainers: 5 personalities (focused/encouraging/technical/competitive/patient) and a
 * star level, their only level (owner ruling 2026-12-03 #1, Equoria-2yb2b.2); the session
 * rate is the star level's price (owner ruling 2026-10-28, Equoria-nawn5;
 * backend/constants/staffLevels.mjs).
 */

import crypto from 'crypto';
import { disciplineValues } from '../../../constants/schema.mjs';
import {
  drawTrainerStarLevel,
  staffLevelFee,
  trainerStarLevelOdds,
} from '../../../constants/staffLevels.mjs';

export const trainerMarketplaceConfig = {
  defaultMarketplaceSize: 6,
  refreshIntervalHours: 24,
  premiumRefreshCost: 50,

  // Star level odds (out of 100). Owner ruling 2026-12-03 #1 (Equoria-2yb2b.2): the star
  // level is drawn directly, at the odds the retired skill-tier draw gave each level.
  // These odds, and the session price (the star level's), live with the star levels in
  // backend/constants/staffLevels.mjs.
  starLevelDistribution: trainerStarLevelOdds,

  // Discipline specialties: an even pick across every competition discipline
  // (owner ruling 2026-10-21), so a new discipline appears without an edit here.
  SPECIALTIES: disciplineValues,
};

const PERSONALITIES = ['focused', 'encouraging', 'technical', 'competitive', 'patient'];

function generateFirstName() {
  const names = [
    'Alex',
    'Jordan',
    'Casey',
    'Morgan',
    'Riley',
    'Avery',
    'Quinn',
    'Sage',
    'Blake',
    'Cameron',
    'Dakota',
    'Emery',
    'Finley',
    'Harper',
    'Hayden',
    'Jamie',
    'Kendall',
    'Logan',
    'Parker',
    'Peyton',
    'Reese',
    'River',
    'Rowan',
    'Skyler',
    'Taylor',
    'Drew',
    'Ellis',
    'Kai',
    'Remy',
    'Shay',
  ];
  return names[Math.floor(Math.random() * names.length)];
}

function generateLastName() {
  const lastNames = [
    'Anderson',
    'Brooks',
    'Carter',
    'Davis',
    'Evans',
    'Foster',
    'Garcia',
    'Harris',
    'Johnson',
    'Kelly',
    'Lewis',
    'Miller',
    'Nelson',
    'Parker',
    'Roberts',
    'Smith',
    'Taylor',
    'Turner',
    'Walker',
    'Wilson',
    'Young',
    'Adams',
    'Baker',
    'Clark',
    'Cooper',
    'Edwards',
    'Fisher',
    'Green',
  ];
  return lastNames[Math.floor(Math.random() * lastNames.length)];
}

// Which bios each star level reads from: the same pairs of levels the retired skill
// tiers grouped (Equoria-2yb2b.2), so every level keeps the bios it had.
const bioGroupByStarLevel = Object.freeze({
  rookie: 'newer',
  novice: 'newer',
  intermediate: 'seasoned',
  advanced: 'seasoned',
  expert: 'expert',
});

// Owner ruling 2026-10-29 (q278, Equoria-45u5g): a trainer's speciality is a secret
// until Expert, so only the Expert bios name it.
function generateBio(firstName, starLevel, specialty) {
  const bios = {
    newer: [
      `${firstName} is a newer trainer building their reputation.`,
      `Enthusiastic and dedicated, ${firstName} brings fresh training methods.`,
    ],
    seasoned: [
      `${firstName} has several years of training experience.`,
      `A reliable trainer, ${firstName} has helped many horses improve.`,
    ],
    expert: [
      `${firstName} is a highly sought-after ${specialty} trainer with a proven track record.`,
      `Renowned in the ${specialty} community, ${firstName} has produced multiple champions.`,
    ],
  };
  const options = bios[bioGroupByStarLevel[starLevel]];
  return options[Math.floor(Math.random() * options.length)];
}

/**
 * Generate a single random marketplace trainer.
 * @returns {Object}
 */
export function generateRandomTrainer() {
  const starLevel = drawTrainerStarLevel();
  const { SPECIALTIES } = trainerMarketplaceConfig;
  const specialty = SPECIALTIES[Math.floor(Math.random() * SPECIALTIES.length)];
  const personality = PERSONALITIES[Math.floor(Math.random() * PERSONALITIES.length)];
  const sessionRate = staffLevelFee(starLevel);
  const firstName = generateFirstName();
  const lastName = generateLastName();

  return {
    marketplaceId: `mkt-trainer-${crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`}`,
    firstName,
    lastName,
    starLevel,
    personality,
    speciality: specialty,
    sessionRate,
    bio: generateBio(firstName, starLevel, specialty),
    availability: true,
  };
}

function generateStarterTrainer() {
  const firstName = generateFirstName();
  const specialty = 'Dressage';

  return {
    marketplaceId: `mkt-trainer-${crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`}`,
    firstName,
    lastName: generateLastName(),
    starLevel: 'rookie',
    personality: 'patient',
    speciality: specialty,
    sessionRate: staffLevelFee('rookie'),
    bio: generateBio(firstName, 'rookie', specialty),
    availability: true,
  };
}

/**
 * Generate a full trainer marketplace.
 * @param {number} size
 * @returns {Array}
 */
export function generateTrainerMarketplace(size = trainerMarketplaceConfig.defaultMarketplaceSize) {
  const marketplace = [generateStarterTrainer()];
  for (let i = 1; i < size; i++) {
    marketplace.push(generateRandomTrainer());
  }
  return marketplace;
}

export function trainerMarketplaceNeedsRefresh(lastRefresh) {
  if (!lastRefresh) {
    return true;
  }
  const hoursDiff = (Date.now() - new Date(lastRefresh).getTime()) / (1000 * 60 * 60);
  return hoursDiff >= trainerMarketplaceConfig.refreshIntervalHours;
}

export function getTrainerRefreshCost(lastRefresh) {
  return trainerMarketplaceNeedsRefresh(lastRefresh)
    ? 0
    : trainerMarketplaceConfig.premiumRefreshCost;
}
