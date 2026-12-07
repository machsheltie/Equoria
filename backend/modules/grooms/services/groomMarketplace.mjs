/**
 * Groom Marketplace Service
 * Handles the generation and management of available grooms for hire
 *
 * Features:
 * - Generate Rookie grooms for hire
 * - Marketplace refresh mechanics (daily/weekly)
 * - Weekly pricing based on star level
 * - Availability tracking
 */

import crypto from 'crypto';
import { groomPersonalityValues } from '../../../constants/schema.mjs';
import { staffLevelFee } from '../../../constants/staffLevels.mjs';

// Marketplace configuration
export const marketplaceConfig = {
  // Marketplace size and refresh
  defaultMarketplaceSize: 12,
  maxMarketplaceSize: 20,
  minMarketplaceSize: 6,

  // Refresh timing (in hours)
  // Test mode uses 1 hour so two consecutive HTTP calls in a single integration
  // test can never cross the threshold and trigger a mid-test regeneration (which
  // surfaced as a flake in groomMarketplaceAPI.test.mjs › "should return same
  // marketplace on subsequent calls" on slow CI — Equoria-26to). Tests that need
  // an expired marketplace call forceExpireMarketplace() explicitly; nothing
  // relied on the prior 10-second auto-expiry. Production stays daily.
  refreshIntervalHours: process.env.NODE_ENV === 'test' ? 1 : 24,
  premiumRefreshCost: 100, // Cost for manual refresh
};

/**
 * Generate a random groom for the marketplace
 * @returns {Object} Generated groom data
 */
export function generateRandomGroom() {
  // A new groom starts at Rookie (q177).
  const starLevel = 'rookie';
  const experience = Math.floor(Math.random() * 2) + 1;

  // Select random personality
  const personality =
    groomPersonalityValues[Math.floor(Math.random() * groomPersonalityValues.length)];

  const sessionRate = experience === 1 ? 15 : 17;

  // Generate random name
  const firstName = generateRandomName();
  const lastName = generateRandomLastName();

  // Generate bio
  const bio = generateRandomBio(firstName);

  return {
    firstName,
    lastName,
    starLevel,
    weeklyFee: staffLevelFee(starLevel),
    personality,
    experience,
    sessionRate,
    bio,
    availability: true,
    marketplaceId: generateMarketplaceId(),
  };
}

/**
 * Generate random first name
 * @returns {string} Random first name
 */
function generateRandomName() {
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
    'Tatum',
    'Drew',
    'Ellis',
    'Emerson',
    'Gray',
    'Kai',
    'Lane',
    'Marlowe',
    'Phoenix',
    'Remy',
    'Shay',
  ];

  return names[Math.floor(Math.random() * names.length)];
}

/**
 * Generate random last name
 * @returns {string} Random last name
 */
function generateRandomLastName() {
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
    'Hall',
    'Hill',
    'King',
    'Lee',
    'Moore',
    'Phillips',
    'Reed',
    'Scott',
  ];

  return lastNames[Math.floor(Math.random() * lastNames.length)];
}

/**
 * Generate random bio for groom
 * @param {string} firstName - Groom's first name
 * @returns {string} Generated bio
 */
function generateRandomBio(firstName) {
  const templates = [
    `${firstName} is new to professional horse care but shows great enthusiasm and dedication.`,
    `Fresh out of training, ${firstName} is eager to learn and grow in the equestrian field.`,
    `${firstName} brings a fresh perspective and boundless energy to horse care.`,
  ];
  return templates[Math.floor(Math.random() * templates.length)];
}

/**
 * Generate unique marketplace ID
 * @returns {string} Unique marketplace ID
 */
function generateMarketplaceId() {
  // Use crypto.randomUUID if available, otherwise fallback to timestamp + random
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `mkt-${crypto.randomUUID()}`;
  }

  // Fallback for environments without crypto.randomUUID
  const timestamp = Date.now();
  const random1 = Math.floor(Math.random() * 1000000);
  const random2 = Math.floor(Math.random() * 1000000);
  return `mkt-${timestamp}-${random1}-${random2}`;
}

/**
 * Generate marketplace of available grooms
 * @param {number} size - Number of grooms to generate
 * @returns {Array} Array of generated grooms
 */
export function generateMarketplace(size = marketplaceConfig.defaultMarketplaceSize) {
  const marketplace = [];

  for (let i = 0; i < size; i++) {
    marketplace.push(generateRandomGroom());
  }

  return marketplace;
}

/**
 * Check if marketplace needs refresh
 * @param {Date} lastRefresh - Last refresh timestamp
 * @returns {boolean} True if refresh is needed
 */
export function needsRefresh(lastRefresh) {
  if (!lastRefresh) {
    return true;
  }

  const now = new Date();
  const timeDiff = now - new Date(lastRefresh);
  const hoursDiff = timeDiff / (1000 * 60 * 60);

  return hoursDiff >= marketplaceConfig.refreshIntervalHours;
}

/**
 * Calculate refresh cost for premium refresh
 * @param {Date} lastRefresh - Last refresh timestamp
 * @returns {number} Cost for premium refresh (0 if free refresh available)
 */
export function getRefreshCost(lastRefresh) {
  if (needsRefresh(lastRefresh)) {
    return 0; // Free refresh available
  }

  return marketplaceConfig.premiumRefreshCost;
}
