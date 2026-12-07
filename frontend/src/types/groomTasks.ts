/**
 * Groom Task Types for Story 7-3 (Task Assignment UI)
 *
 * Client-side task catalog for the groom task assignment UI: age eligibility,
 * durations, effects, and category groupings. It is NOT a mirror of the backend:
 * backend/config/groomConfig.mjs no longer holds task lists (Equoria-u5q75), and
 * nothing in the backend or the live care flow reads this file. The live source
 * of truth for a foal's activities is the weekly care schedule in
 * backend/modules/grooms/services/foalCareSchedule.mjs, delivered to the client
 * through the groom care API (GET /grooms/care/:horseId, read by
 * lib/api/groomCare.ts). The only in-repo consumer is the re-export in
 * types/index.ts.
 *
 * Task categories:
 * - Enrichment (0-2 years): Epigenetic trait development and bonding
 * - Foal Grooming (1-3 years): Grooming behavior and presentation prep
 * - General Grooming (3+ years): Care and bonding for adult horses
 */

export type TaskCategory = 'enrichment' | 'foalGrooming' | 'generalGrooming';

export interface TaskEffect {
  label: string;
  type: 'positive' | 'neutral';
}

export interface TaskInfo {
  id: string;
  name: string;
  category: TaskCategory;
  minAge: number;
  maxAge?: number; // undefined = no upper limit
  recommendedDurationMinutes: number;
  effects: TaskEffect[];
  description: string;
}

/** Age thresholds for the task catalog below (client-side values, not read from the backend) */
export const taskAgeThresholds = {
  foalEnrichmentMin: 0,
  foalEnrichmentMax: 2,
  foalGroomingMin: 1,
  foalGroomingMax: 3,
  generalGroomingMin: 3,
} as const;

/** All task definitions with durations and effects */
export const taskData: TaskInfo[] = [
  // Foal Enrichment Tasks (0-2 years)
  {
    id: 'desensitization',
    name: 'Desensitization',
    category: 'enrichment',
    minAge: taskAgeThresholds.foalEnrichmentMin,
    maxAge: taskAgeThresholds.foalEnrichmentMax,
    recommendedDurationMinutes: 30,
    effects: [
      { label: 'Reduces fear response', type: 'positive' },
      { label: 'Develops bold trait', type: 'positive' },
      { label: 'Improves bond score', type: 'positive' },
    ],
    description: 'Expose the foal to new stimuli in a controlled, safe environment.',
  },
  {
    id: 'trustBuilding',
    name: 'Trust Building',
    category: 'enrichment',
    minAge: taskAgeThresholds.foalEnrichmentMin,
    maxAge: taskAgeThresholds.foalEnrichmentMax,
    recommendedDurationMinutes: 45,
    effects: [
      { label: 'Increases bond score', type: 'positive' },
      { label: 'Develops gentle trait', type: 'positive' },
    ],
    description: 'Build a foundation of trust through calm, consistent interaction.',
  },
  {
    id: 'showgroundExposure',
    name: 'Showground Exposure',
    category: 'enrichment',
    minAge: taskAgeThresholds.foalEnrichmentMin,
    maxAge: taskAgeThresholds.foalEnrichmentMax,
    recommendedDurationMinutes: 60,
    effects: [
      { label: 'Builds confidence in crowds', type: 'positive' },
      { label: 'Develops competition readiness', type: 'positive' },
    ],
    description: 'Introduce the foal to the sights, sounds, and smells of competitions.',
  },
  {
    id: 'earlyTouch',
    name: 'Early Touch',
    category: 'enrichment',
    minAge: taskAgeThresholds.foalEnrichmentMin,
    maxAge: taskAgeThresholds.foalEnrichmentMax,
    recommendedDurationMinutes: 20,
    effects: [
      { label: 'Improves handling tolerance', type: 'positive' },
      { label: 'Increases bond score', type: 'positive' },
    ],
    description: 'Gentle handling of legs, hooves, and face to normalize human touch.',
  },
  {
    id: 'gentleTouch',
    name: 'Gentle Touch',
    category: 'enrichment',
    minAge: taskAgeThresholds.foalEnrichmentMin,
    maxAge: taskAgeThresholds.foalEnrichmentMax,
    recommendedDurationMinutes: 25,
    effects: [{ label: 'Develops calm demeanor', type: 'positive' }],
    description: 'Soft grooming and stroking to promote relaxation and socialization.',
  },
  {
    id: 'feedingAssistance',
    name: 'Feeding Assistance',
    category: 'enrichment',
    minAge: taskAgeThresholds.foalEnrichmentMin,
    maxAge: taskAgeThresholds.foalEnrichmentMax,
    recommendedDurationMinutes: 15,
    effects: [
      { label: 'Strengthens human-horse bond', type: 'positive' },
      { label: 'Increases trust', type: 'positive' },
    ],
    description: 'Hand-feeding treats or supplemental nutrition to build positive associations.',
  },
  {
    id: 'environmentExploration',
    name: 'Environment Exploration',
    category: 'enrichment',
    minAge: taskAgeThresholds.foalEnrichmentMin,
    maxAge: taskAgeThresholds.foalEnrichmentMax,
    recommendedDurationMinutes: 40,
    effects: [
      { label: 'Develops curiosity trait', type: 'positive' },
      { label: 'Reduces environmental anxiety', type: 'positive' },
    ],
    description: 'Guide the foal through varied environments to build adaptability.',
  },

  // Foal Grooming Tasks (1-3 years)
  {
    id: 'hoofHandling',
    name: 'Hoof Handling',
    category: 'foalGrooming',
    minAge: taskAgeThresholds.foalGroomingMin,
    maxAge: taskAgeThresholds.foalGroomingMax,
    recommendedDurationMinutes: 20,
    effects: [
      { label: 'Prepares for farrier work', type: 'positive' },
      { label: 'Improves obedience', type: 'positive' },
    ],
    description: 'Practice picking up and holding hooves to prepare for regular farrier care.',
  },
  {
    id: 'tyingPractice',
    name: 'Tying Practice',
    category: 'foalGrooming',
    minAge: taskAgeThresholds.foalGroomingMin,
    maxAge: taskAgeThresholds.foalGroomingMax,
    recommendedDurationMinutes: 30,
    effects: [
      { label: 'Develops patience', type: 'positive' },
      { label: 'Improves obedience', type: 'positive' },
    ],
    description: 'Teach the foal to stand quietly while tied for grooming and care.',
  },
  {
    id: 'spongeBath',
    name: 'Sponge Bath',
    category: 'foalGrooming',
    minAge: taskAgeThresholds.foalGroomingMin,
    maxAge: taskAgeThresholds.foalGroomingMax,
    recommendedDurationMinutes: 25,
    effects: [{ label: 'Acclimates to water', type: 'positive' }],
    description: 'Introduce water and bathing to normalize grooming routines.',
  },
  {
    id: 'coatCheck',
    name: 'Coat Check',
    category: 'foalGrooming',
    minAge: taskAgeThresholds.foalGroomingMin,
    maxAge: taskAgeThresholds.foalGroomingMax,
    recommendedDurationMinutes: 15,
    effects: [
      { label: 'Monitors coat health', type: 'neutral' },
      { label: 'Increases bond score', type: 'positive' },
    ],
    description: 'Inspect and brush the coat to maintain condition and build grooming habits.',
  },
  {
    id: 'maneTailGrooming',
    name: 'Mane & Tail Grooming',
    category: 'foalGrooming',
    minAge: taskAgeThresholds.foalGroomingMin,
    maxAge: taskAgeThresholds.foalGroomingMax,
    recommendedDurationMinutes: 20,
    effects: [
      { label: 'Improves presentation', type: 'positive' },
      { label: 'Strengthens bond', type: 'positive' },
    ],
    description: 'Detangle and groom the mane and tail to improve appearance and calmness.',
  },

  // General Grooming Tasks (3+ years)
  {
    id: 'brushing',
    name: 'Brushing',
    category: 'generalGrooming',
    minAge: taskAgeThresholds.generalGroomingMin,
    recommendedDurationMinutes: 20,
    effects: [
      { label: 'Prevents coat problems', type: 'positive' },
      { label: 'Maintains bond score', type: 'neutral' },
    ],
    description: 'Regular brushing to maintain coat health and prevent skin conditions.',
  },
  {
    id: 'handWalking',
    name: 'Hand-Walking',
    category: 'generalGrooming',
    minAge: taskAgeThresholds.generalGroomingMin,
    recommendedDurationMinutes: 30,
    effects: [{ label: 'Maintains light exercise', type: 'positive' }],
    description: 'Light exercise and mental stimulation outside the stall.',
  },
  {
    id: 'stallCare',
    name: 'Stall Care',
    category: 'generalGrooming',
    minAge: taskAgeThresholds.generalGroomingMin,
    recommendedDurationMinutes: 45,
    effects: [{ label: 'Improves living conditions', type: 'positive' }],
    description: 'Clean and maintain the stall for optimal health and comfort.',
  },
  {
    id: 'bathing',
    name: 'Bathing',
    category: 'generalGrooming',
    minAge: taskAgeThresholds.generalGroomingMin,
    recommendedDurationMinutes: 40,
    effects: [
      { label: 'Removes dirt and sweat', type: 'positive' },
      { label: 'Improves coat condition', type: 'positive' },
    ],
    description: 'Full bath to maintain coat health and hygiene after training or competition.',
  },
  {
    id: 'maneTailTrim',
    name: 'Mane & Tail Trim',
    category: 'generalGrooming',
    minAge: taskAgeThresholds.generalGroomingMin,
    recommendedDurationMinutes: 30,
    effects: [
      { label: 'Maintains show presentation', type: 'positive' },
      { label: 'Prevents tangling', type: 'positive' },
    ],
    description: 'Trim and shape the mane and tail for competitions and general tidiness.',
  },
];

/** Category display metadata */
export const taskCategoryInfo: Record<
  TaskCategory,
  { label: string; icon: string; colorClass: string; badgeClass: string; description: string }
> = {
  enrichment: {
    label: 'Foal Enrichment',
    icon: '🌱',
    colorClass: 'text-green-700',
    badgeClass: 'bg-green-50 text-green-700 border border-green-200',
    description: 'Developmental activities for foals aged 0–2 years',
  },
  foalGrooming: {
    label: 'Foal Grooming',
    icon: '✨',
    colorClass: 'text-[var(--gold-primary)]',
    badgeClass:
      'bg-[rgba(37,99,235,0.15)] text-[var(--gold-primary)] border border-[rgba(37,99,235,0.3)]',
    description: 'Grooming preparation tasks for foals aged 1–3 years',
  },
  generalGrooming: {
    label: 'Adult Grooming',
    icon: '🪮',
    colorClass: 'text-amber-700',
    badgeClass: 'bg-amber-50 text-amber-700 border border-amber-200',
    description: 'Standard grooming and care for horses aged 3+ years',
  },
};

/**
 * Get all tasks available for a horse of a given age.
 * Filters the client-side task catalog by age; the backend applies no such list.
 */
export function getTasksForAge(ageYears: number): TaskInfo[] {
  return taskData.filter((task) => {
    const meetsMin = ageYears >= task.minAge;
    const meetsMax = task.maxAge === undefined || ageYears <= task.maxAge;
    return meetsMin && meetsMax;
  });
}

/**
 * Get tasks grouped by category for a given age.
 */
export function getTasksByCategory(ageYears: number): Record<TaskCategory, TaskInfo[]> {
  const available = getTasksForAge(ageYears);
  return {
    enrichment: available.filter((t) => t.category === 'enrichment'),
    foalGrooming: available.filter((t) => t.category === 'foalGrooming'),
    generalGrooming: available.filter((t) => t.category === 'generalGrooming'),
  };
}

/**
 * Get available categories (non-empty) for a given age.
 */
export function getAvailableCategories(ageYears: number): TaskCategory[] {
  const byCategory = getTasksByCategory(ageYears);
  return (Object.keys(byCategory) as TaskCategory[]).filter((cat) => byCategory[cat].length > 0);
}

/**
 * Format duration in minutes to a human-readable string.
 * e.g. 90 → "1h 30m", 30 → "30m"
 */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}
