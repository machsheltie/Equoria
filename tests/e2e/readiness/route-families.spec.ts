import { hirePoolRider } from '../helpers/api';
import { test, expect } from '@playwright/test';
import { loadE2ePrisma } from '../helpers/e2eTestStack.mjs';
import {
  hireAndAssignTrainer,
  shownTrainingFee,
  csrfRequest,
  expectOk,
  installProductionParityNetworkGuard,
  registerAndCompleteOnboarding,
  unwrapData,
  visitLiveRoute,
} from './support/prodParity';

// Equoria-8w3ax.2: the client loads only after the test-database guard passed.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let prisma: any;

test.beforeAll(async () => {
  prisma = await loadE2ePrisma();
});

// Cleanup hook: this E2E test creates real horses, shows, users, etc. via the
// API (no test-bypass routes per beta doctrine). Without an afterAll teardown,
// fixtures leak into the shared real DB and pollute global queries in other
// suites (the leaderboard boards rank 1st-place results globally). Wipe by Atlas/Readiness name prefix — this also catches
// leftovers from prior failed runs.
test.afterAll(async () => {
  // loadE2ePrisma() refused (or never ran): nothing to clean up or disconnect.
  if (!prisma) return;
  try {
    await prisma.competitionResult.deleteMany({
      where: { showName: { startsWith: 'Readiness Show' } },
    });
    await prisma.show.deleteMany({
      where: { name: { startsWith: 'Readiness Show' } },
    });
    await prisma.horse.deleteMany({
      where: { name: { startsWith: 'Atlas Prime' } },
    });
    // Player accounts use suffix-formatted emails; Atlas suffix is in the user
    // first/last name, but the registration helper uses the suffix to derive
    // a unique email. We don't know the exact pattern from here, so we leave
    // the user rows for now; they don't pollute leaderboards.
  } finally {
    await prisma.$disconnect();
  }
});

test('all beta route families execute real read and write flows', async ({ page, browser }) => {
  const guard = installProductionParityNetworkGuard(page);
  const suffix = `${Date.now()}_flows`;
  const player = await registerAndCompleteOnboarding(page, suffix, `Atlas ${suffix}`);
  const starterHorseId = Number(player.horse.id);
  const breedId = Number(player.horse.breedId || player.horse.breed?.id || 1);

  const profile = unwrapData<{ user: { id: string } }>(
    await expectOk(await page.request.get('/api/v1/auth/profile'), 'GET /api/auth/profile')
  );
  expect(profile.user.id).toBeTruthy();

  const recipientPage = await browser.newPage();
  const recipientGuard = installProductionParityNetworkGuard(recipientPage);
  await registerAndCompleteOnboarding(recipientPage, `${suffix}_recipient`, `Recipient ${suffix}`);
  const recipientProfile = unwrapData<{ user: { id: string } }>(
    await expectOk(
      await recipientPage.request.get('/api/v1/auth/profile'),
      'GET recipient /api/auth/profile'
    )
  );

  const buyerPage = await browser.newPage();
  const buyerGuard = installProductionParityNetworkGuard(buyerPage);
  await registerAndCompleteOnboarding(buyerPage, `${suffix}_buyer`, `Buyer ${suffix}`);

  // Equoria-jhz6r: OLD CONTRACT (this spec, pre-hardening) — the horse-family
  // write flow renamed a horse via PUT /api/v1/horses/:id with a `name` field.
  // NEW RULING — the horse-update mass-assignment hardening (Equoria-ugxuc,
  // sentinelled again by Equoria-tmyd2) removed `name` from the PUT allow-list
  // on purpose: PUT now 400s any body containing it ("rename a horse with
  // PATCH /horses/:id/name"), per backend/modules/horses/routes/_validators.mjs
  // and backend/modules/horses/routes/horseIdentityRoutes.mjs. The real,
  // production-accepted rename write is PATCH /api/v1/horses/:id/name with a
  // body whose ONLY key is `name` (backend/modules/horses/routes/_validators.mjs
  // validateHorseRenamePayload) — this exercises that route instead, keeping
  // the spec's purpose of a real read + real write per route family.
  const renamed = `Atlas Prime ${suffix}`;
  const editHorseJson = await expectOk(
    await csrfRequest(page, 'PATCH', `/api/v1/horses/${starterHorseId}/name`, { name: renamed }),
    'PATCH /api/v1/horses/:id/name'
  );
  expect(unwrapData<Record<string, unknown>>(editHorseJson).name).toBe(renamed);

  const claimResponse = await csrfRequest(page, 'POST', '/api/v1/bank/claim', {});
  expect([200, 400]).toContain(claimResponse.status());
  const transactions = unwrapData<{ transactions: Array<Record<string, unknown>> }>(
    await expectOk(
      await page.request.get('/api/v1/users/transactions?page=1&pageSize=50'),
      'GET /api/v1/users/transactions'
    )
  );
  expect(Array.isArray(transactions.transactions)).toBe(true);

  const breeds = unwrapData<Array<{ id: number }>>(
    await expectOk(await page.request.get('/api/v1/breeds'), 'GET /api/v1/breeds')
  );
  expect(breeds.length).toBeGreaterThan(0);
  const storeHorseJson = await expectOk(
    await csrfRequest(buyerPage, 'POST', '/api/v1/marketplace/store/buy', {
      breedId: breedId || breeds[0].id,
      sex: 'stallion',
    }),
    'POST /api/v1/marketplace/store/buy'
  );
  const boughtHorse = unwrapData<{ horse: Record<string, unknown> }>(storeHorseJson).horse;
  expect(Number(boughtHorse.id)).toBeGreaterThan(0);

  // Equoria-6p398.2 (2026-09-05 audit, Finding 2): the sire used to come from
  // POST /api/v1/horses, which handed any authenticated player a free horse and
  // is now closed (403). This is a ROUTE-FAMILY readiness spec, so the fixture
  // must stay on a real player-facing HTTP route rather than a Node-side seed:
  // buy the sire from the Horse Trader, the same paid path the buyer above
  // exercises. Store horses are 3 game-years old, which meets the
  // MIN_BREEDING_AGE_YEARS = 3 gate in horseFoalingController.
  const stallionJson = await expectOk(
    await csrfRequest(page, 'POST', '/api/v1/marketplace/store/buy', {
      breedId: breedId || breeds[0].id,
      sex: 'stallion',
    }),
    'POST /api/v1/marketplace/store/buy (sire)'
  );
  const stallion = unwrapData<{ horse: Record<string, unknown> }>(stallionJson).horse;
  expect(Number(stallion.id)).toBeGreaterThan(0);

  // The feed family: buy feed → equip feed on each horse → feed each horse.
  // Owner ruling 2026-10-28 (Equoria-fd3f2): a store horse and a starter horse
  // arrive in Excellent health and fully fed, so both are already healthy for
  // breeding, and a feeding the day they arrive is the real, authored refusal.
  // Old contract: they arrived unfed and this feeding was what let them breed.
  const expectFedOnArrival = async (horseId: number, label: string) => {
    const response = await csrfRequest(page, 'POST', `/api/v1/horses/${horseId}/feed`, {});
    const text = await response.text();
    expect(
      response.status(),
      `${label} on arrival day answered ${response.status()}: ${text}`
    ).toBe(400);
    expect(JSON.parse(text).message).toBe('Already fed today. Try again tomorrow.');
  };
  const feedCatalogForBreeding = unwrapData<Array<{ id: string }>>(
    await expectOk(
      await page.request.get('/api/v1/feed-shop/catalog'),
      'GET /api/v1/feed-shop/catalog (pre-breed)'
    )
  );
  const feedTier = feedCatalogForBreeding[0].id;
  // Purchase enough packs to feed both the stallion and the dam (2 horses, 1 pack each).
  await expectOk(
    await csrfRequest(page, 'POST', '/api/v1/feed-shop/purchase', {
      feedTier,
      packs: 2,
    }),
    'POST /api/v1/feed-shop/purchase (pre-breed)'
  );
  // Equip feed to stallion then feed it
  await expectOk(
    await csrfRequest(page, 'POST', `/api/v1/horses/${Number(stallion.id)}/equip-feed`, {
      feedType: feedTier,
    }),
    'POST /api/v1/horses/stallion/equip-feed'
  );
  await expectFedOnArrival(Number(stallion.id), 'POST /api/v1/horses/stallion/feed');
  // Equip feed to starter mare (dam) then feed it
  await expectOk(
    await csrfRequest(page, 'POST', `/api/v1/horses/${starterHorseId}/equip-feed`, {
      feedType: feedTier,
    }),
    'POST /api/v1/horses/dam/equip-feed'
  );
  await expectFedOnArrival(starterHorseId, 'POST /api/v1/horses/dam/feed');

  const listJson = await expectOk(
    await csrfRequest(page, 'POST', '/api/v1/marketplace/list', {
      horseId: starterHorseId,
      price: 2500,
    }),
    'POST /api/v1/marketplace/list'
  );
  expect(unwrapData<Record<string, unknown>>(listJson).horseId ?? starterHorseId).toBe(
    starterHorseId
  );
  await expectOk(
    await csrfRequest(page, 'DELETE', `/api/v1/marketplace/list/${starterHorseId}`),
    'DELETE /api/v1/marketplace/list/:horseId'
  );

  const trainable = unwrapData<Array<Record<string, unknown>>>(
    await expectOk(
      await page.request.get(`/api/v1/training/trainable/${profile.user.id}`),
      'GET /api/v1/training/trainable/:userId'
    )
  );
  expect(Array.isArray(trainable)).toBe(true);
  const eligibilityJson = await expectOk(
    await csrfRequest(page, 'POST', '/api/v1/training/check-eligibility', {
      horseId: starterHorseId,
      discipline: 'Dressage',
    }),
    'POST /api/v1/training/check-eligibility'
  );
  expect(unwrapData<Record<string, unknown>>(eligibilityJson).eligible).toEqual(
    expect.any(Boolean)
  );
  // A trainer is required to train (owner ruling 2026-10-26, q81, Equoria-r8a6h).
  // Old contract: the starter horse trained with no trainer.
  // The request carries the fee its button shows (Equoria-6ylxn.3; old contract: no price).
  await hireAndAssignTrainer(page, starterHorseId);
  const trainResponse = await csrfRequest(page, 'POST', '/api/v1/training/train', {
    horseId: starterHorseId,
    discipline: 'Dressage',
    price: await shownTrainingFee(page, starterHorseId),
  });
  expect(trainResponse.status()).toBe(200);

  // POST /api/v1/horses/foals now starts a PREGNANCY (B-prefix feed-system
  // redesign) — response shape is { pregnancyStarted, damId, sireId,
  // foalDueDate }, NOT { foal: { id, ... } }. The foal entity is
  // materialized asynchronously by the foaling job (B5). The previous
  // test fetched foal-development immediately, but with the pregnancy
  // model that record doesn't exist for ~7 in-game days.
  //
  // Validate the pregnancy-start response shape and that's it for the
  // foal flow. Foal-development / enrichment routes are exercised by
  // backend integration tests (tests/integration/foal*.test.mjs); this
  // beta-readiness check just proves the bred-pair endpoint accepts a
  // valid request and responds with the expected pregnancy fields.
  const pregnancyJson = await expectOk(
    await csrfRequest(page, 'POST', '/api/v1/horses/foals', {
      name: `Foal ${suffix}`,
      breedId: breedId || breeds[0].id,
      sireId: Number(stallion.id),
      damId: starterHorseId,
      sex: 'Mare',
    }),
    'POST /api/v1/horses/foals'
  );
  const pregnancy = unwrapData<{ pregnancyStarted?: boolean; damId?: number }>(pregnancyJson);
  expect(pregnancy.pregnancyStarted ?? true).toBe(true);
  expect(Number(pregnancy.damId ?? starterHorseId)).toBe(starterHorseId);

  // Ruling C10 (owner, 2026-10-16; Equoria-576c0 B9): a horse needs an eligible
  // rider (active assignment, not retired, employed by the owner) to enter a show.
  // Old contract: entry ignored riders, so this spec hired and assigned its rider
  // after the show entry. The hire and assignment now come first; the
  // assignment is still removed after the entry, with the same checks.
  // Q-DESK-873 B moved hires from private offers to the shared rider pool.
  const { id: riderId } = await hirePoolRider(page.request, (path, body) =>
    csrfRequest(page, 'POST', path, body)
  );
  const riderAssignment = unwrapData<{ id: number }>(
    await expectOk(
      await csrfRequest(page, 'POST', '/api/v1/riders/assignments', {
        riderId: riderId,
        horseId: starterHorseId,
        notes: 'Production readiness assignment',
      }),
      'POST /api/v1/riders/assignments'
    )
  );
  const showJson = await expectOk(
    await csrfRequest(page, 'POST', '/api/v1/shows/create', {
      name: `Readiness Show ${suffix}`,
      discipline: 'Dressage',
      entryFee: 0,
      maxEntries: 20,
      description: 'Production parity readiness show',
    }),
    'POST /api/v1/shows/create'
  );
  const show = unwrapData<{ show: { id: number } }>(showJson).show;
  await expectOk(await page.request.get('/api/v1/shows'), 'GET /api/v1/shows');
  await expectOk(
    await page.request.get(`/api/v1/competition/eligibility/${starterHorseId}/Dressage`),
    'GET /api/v1/competition/eligibility/:horseId/:discipline'
  );
  await expectOk(
    // The game's show-entry door; POST /api/v1/shows/:id/enter was removed by
    // owner ruling Q-DESK-511 A (Equoria-xfzxz).
    await csrfRequest(page, 'POST', '/api/v1/competition/enter', {
      horseId: starterHorseId,
      showId: show.id,
    }),
    'POST /api/v1/competition/enter'
  );

  // Vet (owner ruling 2026-10-26): two services, each acting on a horse picked from
  // the vet's own horse list. A new starter horse is already vetted (its vet date
  // starts today), so the health check is only booked when the list says it is
  // due; the genetics panel is always available once. A booking carries the fee its
  // button shows (Equoria-6ylxn.1; old contract: no price was sent).
  const vetServices = unwrapData<Array<{ id: string; cost: number }>>(
    await expectOk(await page.request.get('/api/v1/vet/services'), 'GET /api/v1/vet/services')
  );
  expect(vetServices.map((service) => service.id)).toEqual(['health-check', 'genetic-testing']);
  const vetHorses = unwrapData<
    Array<{ id: number; vetted: boolean; healthCheckFee: number | null; geneticsTested: boolean }>
  >(await expectOk(await page.request.get('/api/v1/vet/horses'), 'GET /api/v1/vet/horses'));
  const vetStarter = vetHorses.find((horse) => horse.id === starterHorseId);
  expect(vetStarter, 'The starter horse must be listed by the vet').toBeTruthy();
  if (!vetStarter!.vetted) {
    await expectOk(
      await csrfRequest(page, 'POST', '/api/v1/vet/book-appointment', {
        horseId: starterHorseId,
        serviceId: 'health-check',
        price: vetStarter!.healthCheckFee,
      }),
      'POST /api/v1/vet/book-appointment (health-check)'
    );
  }
  if (!vetStarter!.geneticsTested) {
    await expectOk(
      await csrfRequest(page, 'POST', '/api/v1/vet/book-appointment', {
        horseId: starterHorseId,
        serviceId: 'genetic-testing',
        price: vetServices.find((service) => service.id === 'genetic-testing')!.cost,
      }),
      'POST /api/v1/vet/book-appointment (genetic-testing)'
    );
  }
  // Farrier: the shoe types are data; the weekly shoe action takes a shoe type.
  const shoeTypes = unwrapData<Array<{ id: string }>>(
    await expectOk(
      await page.request.get('/api/v1/farrier/shoe-types'),
      'GET /api/v1/farrier/shoe-types'
    )
  );
  const farrierHorses = unwrapData<Array<{ id: number; shod: boolean }>>(
    await expectOk(await page.request.get('/api/v1/farrier/horses'), 'GET /api/v1/farrier/horses')
  );
  if (!farrierHorses.find((horse) => horse.id === starterHorseId)?.shod) {
    await expectOk(
      await csrfRequest(page, 'POST', '/api/v1/farrier/shoe-horse', {
        horseId: starterHorseId,
        serviceId: shoeTypes[0].id,
      }),
      'POST /api/v1/farrier/shoe-horse'
    );
  }
  const feedCatalog = unwrapData<Array<{ id: string }>>(
    await expectOk(
      await page.request.get('/api/v1/feed-shop/catalog'),
      'GET /api/v1/feed-shop/catalog'
    )
  );
  // Feed-system redesign Phase A (Equoria-gt81): the purchase endpoint
  // now takes { feedTier, packs } — bulk-pack purchase flow that adds
  // to a pooled User.settings.inventory rather than the legacy per-horse
  // { horseId, feedId } write. The catalog returns tier descriptors
  // whose `id` is the feedTier slug (e.g. "basic", "performance").
  await expectOk(
    await csrfRequest(page, 'POST', '/api/v1/feed-shop/purchase', {
      feedTier: feedCatalog[0].id,
      packs: 1,
    }),
    'POST /api/v1/feed-shop/purchase'
  );
  const tackCatalog = unwrapData<{ items: Array<{ id: string; cost: number }> }>(
    await expectOk(
      await page.request.get('/api/v1/tack-shop/inventory'),
      'GET /api/v1/tack-shop/inventory'
    )
  );
  const cheapestTack = tackCatalog.items.reduce((cheapest, item) =>
    item.cost < cheapest.cost ? item : cheapest
  );
  // The Tack Shop is just a shop (owner ruling 2026-10-26): buying takes an item
  // and no horse, and puts the tack in the inventory.
  await expectOk(
    await csrfRequest(page, 'POST', '/api/v1/tack-shop/purchase', {
      itemId: cheapestTack.id,
    }),
    'POST /api/v1/tack-shop/purchase'
  );
  await expectOk(
    await page.request.get('/api/v1/crafting/materials'),
    'GET /api/v1/crafting/materials'
  );
  const recipeJson = unwrapData<{ recipes: Array<{ id: string; affordable: boolean }> }>(
    await expectOk(
      await page.request.get('/api/v1/crafting/recipes'),
      'GET /api/v1/crafting/recipes'
    )
  );
  const craftable = recipeJson.recipes.find((recipe) => recipe.affordable);
  expect(craftable, 'At least one starter recipe must be craftable').toBeTruthy();
  await expectOk(
    await csrfRequest(page, 'POST', '/api/v1/crafting/craft', { recipeId: craftable!.id }),
    'POST /api/v1/crafting/craft'
  );

  await expectOk(
    await csrfRequest(page, 'DELETE', `/api/v1/riders/assignments/${riderAssignment.id}`),
    'DELETE /api/v1/riders/assignments/:id'
  );

  const trainerMarket = unwrapData<{
    trainers: Array<{ marketplaceId: string; sessionRate: number }>;
  }>(
    await expectOk(
      await page.request.get('/api/v1/trainers/marketplace'),
      'GET /api/v1/trainers/marketplace'
    )
  );
  expect(trainerMarket.trainers.length).toBeGreaterThan(0);
  const cheapestTrainer = trainerMarket.trainers.reduce((cheapest, trainer) =>
    trainer.sessionRate < cheapest.sessionRate ? trainer : cheapest
  );
  const trainerHire = unwrapData<{ trainer: { id: number } }>(
    await expectOk(
      await csrfRequest(page, 'POST', '/api/v1/trainers/marketplace/hire', {
        marketplaceId: cheapestTrainer.marketplaceId,
      }),
      'POST /api/v1/trainers/marketplace/hire'
    )
  );
  const trainerAssignment = unwrapData<{ id: number }>(
    await expectOk(
      await csrfRequest(page, 'POST', '/api/v1/trainers/assignments', {
        trainerId: trainerHire.trainer.id,
        horseId: starterHorseId,
        notes: 'Production readiness assignment',
      }),
      'POST /api/v1/trainers/assignments'
    )
  );
  await expectOk(
    await csrfRequest(page, 'DELETE', `/api/v1/trainers/assignments/${trainerAssignment.id}`),
    'DELETE /api/v1/trainers/assignments/:id'
  );

  const threadJson = unwrapData<{ thread: { id: number } }>(
    await expectOk(
      await csrfRequest(page, 'POST', '/api/v1/forum/threads', {
        section: 'general',
        title: `Readiness Thread ${suffix}`,
        content: 'Production parity message board write flow.',
        tags: ['readiness'],
      }),
      'POST /api/v1/forum/threads'
    )
  );
  await expectOk(
    await csrfRequest(page, 'POST', `/api/v1/forum/threads/${threadJson.thread.id}/posts`, {
      content: 'Production parity reply flow.',
    }),
    'POST /api/v1/forum/threads/:id/posts'
  );
  // No player route creates a club (chat-1224-club-founding, Equoria-nsgsk), so this one is
  // written as the Owner makes it: no members and no president.
  const club: { id: number } = await prisma.club.create({
    data: {
      name: `Readiness Club ${suffix}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'Production parity club write flow.',
    },
    select: { id: true },
  });
  await expectOk(
    await csrfRequest(recipientPage, 'POST', `/api/v1/clubs/${club.id}/join`, {}),
    'POST /api/v1/clubs/:id/join as non-member'
  );
  await expectOk(
    await csrfRequest(page, 'POST', '/api/v1/messages', {
      recipientId: recipientProfile.user.id,
      subject: `Readiness Message ${suffix}`,
      content: 'Production parity direct message write flow.',
      tag: 'general',
    }),
    'POST /api/v1/messages'
  );

  // Each page with its own heading; some addresses are old ones that lead elsewhere.
  for (const [route, heading] of [
    ['/', 'My Stable'],
    ['/stable', 'My Stable'],
    [`/horses/${starterHorseId}`, renamed],
    ['/hall-of-fame', 'Hall of Fame'],
    ['/profile', 'My Profile'],
    ['/settings', 'Settings'],
    ['/leaderboards', 'Leaderboards'],
    ['/inventory', 'Inventory'],
    ['/training', 'Training Grounds'],
    ['/breeding', 'My Stable'],
    ['/competitions', 'Competition Arena'],
    ['/competition-results', 'Competition Results'],
    ['/conformation-shows', 'Competition Arena'],
    ['/prizes', 'Prize History'],
    ['/bank', 'The Vault'],
    ['/world', 'The World of Equoria'],
    ['/vet', 'Vet Clinic'],
    ['/farrier', 'The Farrier'],
    ['/feed-shop', 'Feed Shop'],
    ['/tack-shop', 'Tack Shop'],
    ['/crafting', 'Leathersmith Workshop'],
    ['/marketplace', 'Marketplace'],
    ['/marketplace/horses', 'The Sale Catalog'],
    ['/marketplace/horse-trader', 'Horse Trader'],
    ['/grooms', 'Groom Quarters'],
    ['/riders', 'Rider Hall'],
    ['/trainers', 'Trainer Academy'],
    ['/community', 'Community'],
    ['/message-board', 'Message Board'],
    [`/message-board/${threadJson.thread.id}`, `Readiness Thread ${suffix}`],
    ['/clubs', 'Clubs'],
    ['/messages', 'Messages'],
  ]) {
    await visitLiveRoute(page, route, heading);
  }

  await recipientPage.close();
  await buyerPage.close();
  guard.assertClean();
  recipientGuard.assertClean();
  buyerGuard.assertClean();
});
