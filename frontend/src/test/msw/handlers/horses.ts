import { http, HttpResponse } from 'msw';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * Horse list / detail handlers.
 * Registered after auth, before breeding. First-match-wins order preserved.
 */
export const horseHandlers = [
  // Premium custom-barn entitlement defaults to none; feature tests override this.
  http.get(`${base}/api/v1/custom-barns`, () =>
    HttpResponse.json({ success: true, data: { slots: 0, barns: [], horses: [] } })
  ),
  // (Equoria-0fw18) Deleted dead unversioned training handlers
  // (/api/training/check-eligibility, /train, /status/:horseId[/:discipline],
  // /trainable/:userId). The real client calls /api/v1/training/... which the
  // v1 mirrors below serve; the unversioned twins never matched a request.

  // Horses
  // (Equoria-0fw18) Deleted dead unversioned /api/horses (list) and
  // /api/horses/:id (detail) handlers — the v1 mirrors below serve the real
  // horsesApi.list / horsesApi.get calls (/api/v1/horses[?t=], /api/v1/horses/:id[?t=]).
  // v1 horse list (horsesApi.list → GET /api/v1/horses?t=<timestamp>).
  // The list wire shape (Equoria-uzgyc): the columns of horseListSelect
  // (backend/modules/horses/services/horseRouteQueries.mjs) plus what the list
  // route adds (ageYears, the three health bands, breeding state, latestEvent,
  // firstPlaceWins, hasChampionship). Flat stat columns, `sex`, `breed` as
  // {id,name}; no nested `stats`, `disciplineScores`, `gender`, `traits`,
  // `description` or `parentIds` — those are not on the list (Equoria-apik2).
  http.get(`${base}/api/v1/horses`, () =>
    HttpResponse.json({
      success: true,
      message: 'Found 2 horses',
      pageInfo: { hasMore: false, nextCursor: null },
      data: [
        {
          id: 1,
          name: 'Storm Runner',
          age: 5,
          ageYears: 5,
          dateOfBirth: '2020-01-01T00:00:00Z',
          sex: 'Stallion',
          healthStatus: 'Good',
          feedHealth: 'Good',
          vetHealth: 'Good',
          displayedHealth: 'Good',
          lastFedDate: null,
          hungerSince: null,
          lastVettedDate: null,
          forSale: false,
          salePrice: 0,
          breedId: 1,
          breed: { id: 1, name: 'Thoroughbred' },
          userId: 'user-1',
          user: { id: 'user-1', username: 'testuser' },
          createdAt: '2020-01-01T00:00:00Z',
          speed: 75,
          stamina: 70,
          agility: 65,
          balance: 50,
          precision: 50,
          intelligence: 55,
          boldness: 50,
          flexibility: 50,
          obedience: 50,
          focus: 50,
          strength: 60,
          endurance: 50,
          totalEarnings: 0,
          temperament: 'Calm',
          titlePoints: 0,
          currentTitle: null,
          breedingValueBoost: 0,
          phenotype: null,
          lastShod: null,
          trainingCooldown: null,
          lastGroomed: null,
          imageUrl: null,
          studStatus: 'Not at Stud',
          studFee: 0,
          lastBredDate: null,
          inFoalSinceDate: null,
          breedingCooldownEndsAt: null,
          inFoal: false,
          pendingStudRequest: null,
          latestEvent: null,
          firstPlaceWins: 0,
          hasChampionship: false,
        },
        {
          id: 2,
          name: 'Midnight Dream',
          age: 4,
          ageYears: 4,
          dateOfBirth: '2021-03-15T00:00:00Z',
          sex: 'Mare',
          healthStatus: 'Excellent',
          feedHealth: 'Excellent',
          vetHealth: 'Excellent',
          displayedHealth: 'Excellent',
          lastFedDate: null,
          hungerSince: null,
          lastVettedDate: null,
          forSale: false,
          salePrice: 0,
          breedId: 2,
          breed: { id: 2, name: 'Arabian' },
          userId: 'user-1',
          user: { id: 'user-1', username: 'testuser' },
          createdAt: '2021-03-15T00:00:00Z',
          speed: 80,
          stamina: 75,
          agility: 85,
          balance: 50,
          precision: 50,
          intelligence: 90,
          boldness: 50,
          flexibility: 50,
          obedience: 50,
          focus: 50,
          strength: 55,
          endurance: 50,
          totalEarnings: 0,
          temperament: 'Willing',
          titlePoints: 0,
          currentTitle: null,
          breedingValueBoost: 0,
          phenotype: null,
          lastShod: null,
          trainingCooldown: null,
          lastGroomed: null,
          imageUrl: null,
          studStatus: 'Not at Stud',
          studFee: 0,
          lastBredDate: null,
          inFoalSinceDate: null,
          breedingCooldownEndsAt: null,
          inFoal: false,
          pendingStudRequest: null,
          latestEvent: null,
          firstPlaceWins: 0,
          hasChampionship: false,
        },
      ],
    })
  ),
  // v1 mirror for horse detail (horsesApi.get → GET /api/v1/horses/:id?t=<timestamp>)
  http.get(`${base}/api/v1/horses/:id`, ({ params }) => {
    if (params.id === '999') {
      return HttpResponse.json({ status: 'error', message: 'Horse not found' }, { status: 404 });
    }
    // The detail wire shape (Equoria-yzmos): the whole Horse row that
    // requireOwnership loads (every column, plus the `breed` relation), through
    // withHealth / withAgeYears / breedingStateFields
    // (backend/modules/horses/routes/horseRoutes.mjs GET /:id) and the response
    // guards (colorGenotype dropped until tested; appearanceGenome and
    // appearanceTendencies never sent; epigeneticModifiers as its public view;
    // breed.breedGeneticProfile removed for a player).
    // Flat stat columns, `sex`, `breed` as the relation object, `sireId`/`damId`;
    // no nested `stats`, `gender`, `traits`, `description` or `parentIds`.
    return HttpResponse.json({
      success: true,
      data: {
        id: Number(params.id),
        name: 'Storm Runner',
        sex: 'Stallion',
        dateOfBirth: '2020-01-01T00:00:00.000Z',
        breedId: 1,
        phenotype: null,
        imageUrl: null,
        temperament: 'Calm',
        personality: null,
        precision: 50,
        strength: 60,
        speed: 75,
        agility: 65,
        endurance: 50,
        intelligence: 55,
        stamina: 70,
        balance: 50,
        boldness: 50,
        flexibility: 50,
        obedience: 50,
        focus: 50,
        totalEarnings: 0,
        sireId: 10,
        damId: 11,
        studStatus: 'Not at Stud',
        studFee: 0,
        lastBredDate: null,
        inFoalSinceDate: null,
        pregnancySireId: null,
        pregnancyFeedingsByTier: {},
        pendingFoalName: null,
        forSale: false,
        salePrice: 0,
        healthStatus: 'Good',
        lastVettedDate: null,
        colorGeneticsTested: false,
        bondScore: 0,
        daysGroomedInARow: 0,
        taskLog: null,
        consecutiveDaysFoalCare: 0,
        lastGroomed: null,
        tack: {},
        age: 5,
        userId: 'user-1',
        trainingCooldown: null,
        disciplineScores: { dressage: 45, showJumping: 55 },
        epigeneticModifiers: { positive: [], negative: [], hiddenCount: 0 },
        traitRevealCompletedAt: null,
        conformationScores: {
          head: 20,
          neck: 20,
          shoulders: 20,
          back: 20,
          legs: 20,
          hooves: 20,
          topline: 20,
          hindquarters: 20,
          overallConformation: 20,
        },
        gaitScores: {},
        horseXp: 0,
        availableStatPoints: 0,
        lastShod: null,
        equippedFeedType: null,
        lastFedDate: null,
        hungerSince: null,
        titlePoints: 0,
        currentTitle: null,
        breedingValueBoost: 0,
        createdAt: '2020-01-01T00:00:00.000Z',
        updatedAt: '2020-01-01T00:00:00.000Z',
        breed: {
          id: 1,
          name: 'Thoroughbred',
          description: null,
          defaultTrait: null,
          // No breedGeneticProfile: hiddenBreedOddsResponseGuard removes the key
          // for every non-admin viewer (Equoria-49ouo M1).
        },
        // withHealth: the server-derived health every gate and screen reads (Equoria-u0jop).
        feedHealth: 'Good',
        vetHealth: 'Good',
        displayedHealth: 'Good',
        // withAgeYears
        ageYears: 5,
        // breedingStateFields
        breedingCooldownEndsAt: null,
        inFoal: false,
        pendingStudRequest: null,
      },
    });
  }),
  // The Royal Studbook (horsesApi.getPedigree → GET /api/v1/horses/:id/pedigree,
  // Equoria-kvaii): the default detail horse with the parents its sireId and
  // damId name (sire 10, dam 11) and nothing further back. Id 999 does not exist.
  // Tests about the studbook stub their own tree.
  http.get(`${base}/api/v1/horses/:id/pedigree`, ({ params }) => {
    if (params.id === '999') {
      return HttpResponse.json(
        { success: false, message: 'Horse not found', status: 'fail' },
        { status: 404 }
      );
    }
    const parent = (id: number, name: string, sex: string) => ({
      id,
      name,
      sex,
      breed: 'Thoroughbred',
      colorName: 'Bay',
      shade: null,
      dateOfBirth: '2012-04-01T00:00:00Z',
      imageUrl: null,
      title: null,
      hallOfFame: false,
      sire: null,
      dam: null,
    });
    return HttpResponse.json({
      success: true,
      data: {
        ...parent(Number(params.id), 'Storm Runner', 'Stallion'),
        dateOfBirth: '2020-01-01T00:00:00Z',
        sire: parent(10, 'Thunder Ridge', 'Stallion'),
        dam: parent(11, 'Silver Lark', 'Mare'),
      },
    });
  }),
  // Visitor view (studsApi.visit → GET /api/v1/horses/:id/visit). HorseDetailPage
  // reads it when the owner-only detail read above answers 404 (Equoria-d3tzl).
  // Id 999 does not exist, so the visitor read 404s too, with the shape
  // backend/app/queries/horseVisitRoutes.mjs sends for a missing horse.
  // Other ids fall through: tests that visit a horse stub their own view.
  http.get(`${base}/api/v1/horses/:id/visit`, ({ params }) => {
    if (params.id === '999') {
      return HttpResponse.json(
        { success: false, message: 'Horse not found', status: 'fail' },
        { status: 404 }
      );
    }
    return undefined;
  }),
  // Equoria-40uae: the horse's familiarity with its staff. Default: nobody yet.
  http.get(`${base}/api/v1/horses/:id/staff-familiarity`, ({ params }) =>
    HttpResponse.json({
      success: true,
      data: { horseId: Number(params.id), relationships: [] },
    })
  ),
];
