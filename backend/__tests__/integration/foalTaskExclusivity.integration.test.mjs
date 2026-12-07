/**
 * Foal task categories (groomConfig).
 *
 * The daily-exclusivity half of this suite tested groomSystem's
 * hasAlreadyCompletedFoalTaskToday, which read `dailyTaskRecord`, a field the
 * schema does not have, and had no caller; it went with backend/utils/groomSystem.mjs
 * (Equoria-car5d.5). The one-groom-a-day rule is groomCareService's, tested through
 * POST /grooms/care/:horseId/groom (groomCareRoutes.integration.test.mjs).
 *
 * Real configuration values, no mocks.
 */

import { describe, it, expect } from '@jest/globals';
import { eligibleFoalEnrichmentTasks, foalGroomingTasks } from '../../config/groomConfig.mjs';

describe('Foal Task Exclusivity Integration', () => {
  describe('Configuration Integration', () => {
    it('should have correct task categories defined', () => {
      // Verify enrichment tasks (updated to match actual config)
      expect(eligibleFoalEnrichmentTasks).toEqual([
        'desensitization',
        'trustBuilding',
        'showgroundExposure',
        'earlyTouch',
        'gentleTouch',
        'feedingAssistance',
        'environmentExploration',
      ]);

      // Verify grooming tasks (updated to match actual config)
      expect(foalGroomingTasks).toEqual([
        'hoofHandling',
        'tyingPractice',
        'spongeBath',
        'coatCheck',
        'maneTailGrooming',
      ]);
    });

    it('should have no overlap between task categories', () => {
      const enrichmentSet = new Set(eligibleFoalEnrichmentTasks);
      const groomingSet = new Set(foalGroomingTasks);

      const intersection = [...enrichmentSet].filter(task => groomingSet.has(task));
      expect(intersection).toHaveLength(0);
    });
  });
});
