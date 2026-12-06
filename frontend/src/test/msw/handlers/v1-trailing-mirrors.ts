import { http, HttpResponse } from 'msw';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * Trailing v1 mirror handlers — registered LAST in the exported `handlers`
 * array (after clubs). Covers: training status/trainable, grooms-by-user,
 * foal detail/development/activities, and breeding
 * prediction (breeding-data, lineage-analysis). First-match-wins order
 * preserved.
 */
export const v1TrailingMirrorHandlers = [
  // ── v1 Training status / trainable mirrors ─────────────────────────────────
  // useTrainingOverview calls /api/v1/training/status/:horseId
  // useTrainingStatus calls /api/v1/training/status/:horseId/:discipline
  // useTrainableHorses calls /api/v1/training/trainable/:userId
  http.get(`${base}/api/v1/training/status/:horseId/:discipline`, ({ params }) =>
    HttpResponse.json({
      success: true,
      data: {
        discipline: params.discipline,
        score: 42,
        expectedDisciplineGain: 5,
        nextEligibleDate: null,
        lastTrainedAt: '2025-12-01T00:00:00Z',
      },
    })
  ),
  http.get(`${base}/api/v1/training/status/:horseId`, () =>
    HttpResponse.json({
      success: true,
      data: [
        { discipline: 'dressage', score: 42, nextEligibleDate: null },
        { discipline: 'racing', score: 55, nextEligibleDate: '2025-12-10T00:00:00Z' },
      ],
    })
  ),
  http.get(`${base}/api/v1/training/trainable/:userId`, ({ params }) =>
    HttpResponse.json({
      success: true,
      data: [
        {
          id: 1,
          name: 'Storm Runner',
          bestDisciplines: ['racing', 'eventing'],
          level: 15,
          nextEligibleAt: null,
          breed: 'Thoroughbred',
          userId: params.userId,
        },
      ],
    })
  ),

  // ── v1 Grooms user mirror ──────────────────────────────────────────────────
  // useUserGrooms calls /api/v1/grooms/user/:userId
  http.get(`${base}/api/v1/grooms/user/:userId`, () =>
    HttpResponse.json({
      success: true,
      data: [
        {
          id: 10,
          name: 'Alice Thornton',
          skillLevel: 'Expert',
          specialty: 'Dressage',
          personality: 'gentle',
          experience: 8,
          sessionRate: 150,
          isActive: true,
          availableSlots: 2,
          currentAssignments: 1,
          maxAssignments: 3,
        },
      ],
    })
  ),

  // ── v1 Foal mirrors ────────────────────────────────────────────────────────
  // useFoal calls /api/v1/foals/:id
  // useFoalDevelopment calls /api/v1/foals/:id/development
  // useFoalActivities calls /api/v1/foals/:id/activities
  http.get(`${base}/api/v1/foals/:id`, ({ params }) =>
    HttpResponse.json({
      success: true,
      data: {
        id: Number(params.id),
        name: 'Foal Example',
        sireId: 1,
        damId: 2,
        ageDays: 12,
        traits: ['bold', 'focused'],
      },
    })
  ),
  http.get(`${base}/api/v1/foals/:id/development`, () =>
    HttpResponse.json({
      success: true,
      data: {
        foal: { id: 1, name: 'TestFixture-Foal', age: 0, breed: 'X', owner: 'Y' },
        ageInDays: 1,
        ageInWeeks: 0,
        birthDate: '2026-12-01T00:00:00.000Z',
        bondScore: 50,
        activityHistory: [],
        completedMilestones: [{ id: 'bond-25', timestamp: '2026-12-02T12:00:00.000Z' }],
      },
    })
  ),
  http.get(`${base}/api/v1/foals/:id/activities`, () =>
    HttpResponse.json({
      success: true,
      data: [{ id: 1, activity: 'trustBuilding', duration: 30, createdAt: '2025-12-02T00:00:00Z' }],
    })
  ),

  // ── v1 Breeding prediction mirrors ────────────────────────────────────────
  // useHorseBreedingData calls /api/v1/horses/:id/breeding-data
  http.get(`${base}/api/v1/horses/:id/breeding-data`, ({ params }) =>
    HttpResponse.json({
      success: true,
      data: {
        horseId: Number(params.id),
        breedingHistory: [],
        offspringCount: 0,
        lastBreedingDate: null,
        breedingCooldownEnd: null,
      },
    })
  ),
];
