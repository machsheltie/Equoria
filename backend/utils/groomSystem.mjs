/**
 * Groom Management System
 * Groom constants and assignment helpers. Bond is changed only by groomCareService (+5 per daily groom, cap 100).
 */

import logger from './logger.mjs';
import { eligibleFoalEnrichmentTasks, foalGroomingTasks } from '../config/groomConfig.mjs';
// Equoria-95yrv fix round 1 (F1): the foal-assignment door moved to its own module
// when it became transactional — see that file's header. Re-exported here so every
// importer (the handlers, foalController, the suites) is unchanged.
export { assignGroomToFoal } from '../modules/grooms/services/groomFoalAssignmentService.mjs';

/**
 * Personality traits and their effects
 */
export const personalityTraits = {
  gentle: {
    name: 'Gentle',
    bondingModifier: 1.2,
    description: 'Calm and patient approach',
  },
  energetic: {
    name: 'Energetic',
    bondingModifier: 1.1,
    description: 'Active and enthusiastic',
  },
  patient: {
    name: 'Patient',
    bondingModifier: 1.3,
    description: 'Takes time with each horse',
  },
  strict: {
    name: 'Strict',
    bondingModifier: 0.9,
    description: 'Disciplined and structured',
  },
};

/**
 * Default groom profiles for automatic assignment
 */
export const defaultGrooms = [
  {
    name: 'Sarah Johnson',
    experience: 5,
    starLevel: 'rookie',
    personality: 'gentle',
    sessionRate: 18.0,
    bio: 'Experienced with young horses and known for a gentle touch.',
    availability: {
      monday: true,
      tuesday: true,
      wednesday: true,
      thursday: true,
      friday: true,
      saturday: true,
      sunday: false,
    },
  },
  {
    name: 'Mike Rodriguez',
    experience: 8,
    starLevel: 'rookie',
    personality: 'patient',
    sessionRate: 25.0,
    bio: 'Veteran horse caretaker with extensive experience.',
    availability: {
      monday: true,
      tuesday: true,
      wednesday: true,
      thursday: true,
      friday: true,
      saturday: false,
      sunday: true,
    },
  },
  {
    name: 'Emma Thompson',
    experience: 3,
    starLevel: 'rookie',
    personality: 'energetic',
    sessionRate: 20.0,
    bio: 'Brings energy and patience to the stable.',
    availability: {
      monday: true,
      tuesday: true,
      wednesday: false,
      thursday: true,
      friday: true,
      saturday: true,
      sunday: true,
    },
  },
];

/**
 * Check if a foal has already completed a foal-specific task today
 * Enforces daily task exclusivity - foals can only complete one task per day from either category
 * @param {Object} foal - Foal object with dailyTaskRecord
 * @param {string} today - Today's date string (YYYY-MM-DD format)
 * @returns {boolean} True if foal has completed any enrichment or grooming task today
 */
export function hasAlreadyCompletedFoalTaskToday(foal, today) {
  try {
    // Handle edge cases
    if (!foal || !today || typeof today !== 'string' || today.trim() === '') {
      return false;
    }

    // Check if foal has a daily task record
    if (!foal.dailyTaskRecord || typeof foal.dailyTaskRecord !== 'object') {
      return false;
    }

    // Get today's task log
    const todayLog = foal.dailyTaskRecord[today];

    // If no tasks recorded for today, return false
    if (!todayLog || !Array.isArray(todayLog) || todayLog.length === 0) {
      return false;
    }

    // Check if any task in today's log is a foal-specific task
    return todayLog.some(
      task => eligibleFoalEnrichmentTasks.includes(task) || foalGroomingTasks.includes(task),
    );
  } catch (error) {
    logger.error(`[groomSystem.hasAlreadyCompletedFoalTaskToday] Error: ${error.message}`);
    return false; // Fail safe - allow interaction if there's an error
  }
}
