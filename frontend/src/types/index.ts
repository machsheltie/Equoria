/**
 * Barrel re-export for frontend domain types that still have a shared public
 * owner. Endpoint DTOs live under `lib/api`; feature views derive from those
 * DTOs instead of being reintroduced here as entity-wide `Horse`/`Foal`
 * contracts.
 */

// Groom and rider domain types — no known cross-file collisions.
export * from './groomLegacy';
export * from './groomPersonality';
export * from './groomTasks';
export * from './riderCareer';
export * from './riderPersonality';
