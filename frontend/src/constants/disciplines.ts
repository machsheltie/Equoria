/**
 * Shared discipline constants — mirrors backend/constants/schema.mjs DISCIPLINES
 *
 * Single source of truth for all 24 competition disciplines used in the game.
 * Import from here anywhere the discipline list is needed (filters, dropdowns,
 * training selectors, etc.) so that additions only require one change.
 */

export const disciplineValues = [
  'Racing',
  'Show Jumping',
  'Dressage',
  'Cross Country',
  'Western Pleasure',
  'Reining',
  'Cutting',
  'Barrel Racing',
  'Roping',
  'Team Penning',
  'Rodeo',
  'Hunter',
  'Saddleseat',
  'Endurance',
  'Eventing',
  'Vaulting',
  'Polo',
  'Combined Driving',
  'Fine Harness',
  'Gaited',
  'Gymkhana',
  'Steeplechase',
  'Harness Racing',
  'Pleasure Driving',
] as const;

export type Discipline = (typeof disciplineValues)[number];

/**
 * The three stats each discipline counts, most important first: mirrors
 * backend/modules/competition/rules/disciplineRules.mjs. The player guide's table is held to it.
 */
export const disciplineStatMap: Record<string, [string, string, string]> = {
  'Western Pleasure': ['focus', 'obedience', 'precision'],
  Reining: ['agility', 'flexibility', 'precision'],
  Cutting: ['intelligence', 'focus', 'agility'],
  'Barrel Racing': ['speed', 'agility', 'flexibility'],
  Roping: ['precision', 'focus', 'strength'],
  'Team Penning': ['intelligence', 'agility', 'speed'],
  Rodeo: ['strength', 'agility', 'stamina'],
  Hunter: ['balance', 'precision', 'focus'],
  Saddleseat: ['flexibility', 'balance', 'strength'],
  Endurance: ['stamina', 'intelligence', 'focus'],
  Eventing: ['focus', 'stamina', 'intelligence'],
  Dressage: ['precision', 'flexibility', 'obedience'],
  'Show Jumping': ['strength', 'balance', 'intelligence'],
  Vaulting: ['balance', 'obedience', 'flexibility'],
  Polo: ['agility', 'intelligence', 'speed'],
  'Cross Country': ['stamina', 'strength', 'intelligence'],
  'Combined Driving': ['obedience', 'strength', 'stamina'],
  'Fine Harness': ['flexibility', 'precision', 'obedience'],
  Gaited: ['flexibility', 'balance', 'obedience'],
  Gymkhana: ['agility', 'speed', 'focus'],
  Steeplechase: ['stamina', 'speed', 'balance'],
  Racing: ['speed', 'stamina', 'strength'],
  'Harness Racing': ['speed', 'stamina', 'precision'],
  'Pleasure Driving': ['obedience', 'focus', 'balance'],
};
