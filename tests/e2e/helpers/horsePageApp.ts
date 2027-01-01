/**
 * The real game in a real browser with the new horse page at /horses/:id, for
 * horse-page-layout.spec.ts (Equoria-mz0at.15). No route leads to the page yet, so the
 * two lines Equoria-mz0at.5 will change are changed here, as the browser loads them;
 * once that has landed, only the answers are left. The server's answers are given, so
 * that a horse can be anything and any answer can be slow or fail.
 */
import type { Page, Route } from '@playwright/test';
import { gameCalendarDate } from '../../../backend/utils/gameTime.mjs';

const json = (route: Route, body: object, status = 200) => route.fulfill({ status, json: body });
export const refuse =
  (status: number, message = 'No') =>
  (route: Route) =>
    json(route, { success: false, message }, status);

type Answer = object | null | ((_route: Route) => unknown);
/** Answers by the end of their address, or by `POST /its/address`. */
export type HorseAnswers = Record<string, Answer>;

/** Born this many game days ago; seven make a year. */
export const born = (days: number) => gameCalendarDate(new Date(), -days).toISOString();

const stats = {
  precision: 31,
  strength: 132,
  speed: 33,
  agility: 34,
  intelligence: 36,
  stamina: 237,
  balance: 38,
  flexibility: 40,
  obedience: 41,
  focus: 42,
};

export const thunder = {
  id: 7,
  name: 'Thunder',
  breed: { id: 3, name: 'American Saddlebred' },
  breedId: 3,
  imageUrl: '/images/breeds/american_saddlebred/goldenbay.webp',
  phenotype: { colorName: 'Golden Bay' },
  sex: 'Stallion',
  age: 5,
  ageYears: 5,
  dateOfBirth: born(37),
  displayedHealth: 'Very Good',
  feedHealth: 'Good',
  vetHealth: 'Very Good',
  temperament: 'Spirited',
  bondScore: 40,
  equippedFeedType: 'basic',
  currentTitle: 'Noteworthy',
  titlePoints: 30,
  sireId: 50,
  damId: 51,
  ...stats,
};

/** The same kind of horse as another player's visitor reads it. */
export const visited = {
  id: 99,
  name: 'Moonrise Sonata',
  breed: 'Friesian',
  breedId: 4,
  sex: 'Stallion',
  age: 7,
  colorName: 'Black',
  shade: 'dark',
  imageUrl: null,
  stats,
  temperament: 'Willing',
  dateOfBirth: born(52),
  revealedTraits: { positive: [], negative: [] },
  traitDiscovery: { positive: [], negative: [], dormant: [], hiddenCount: 2 },
  showRecord: { wins: 2, secondPlaces: 1, thirdPlaces: 1, winnings: 1300, points: 2350 },
  careTeam: {
    trainer: { name: 'Alice Thornton', starLevel: 'advanced' },
    groom: null,
    rider: null,
  },
  displayedHealth: 'Good',
  feedHealth: 'Good',
  bondScore: 40,
  disciplineScores: { Dressage: 12 },
  conformation: { head: 70, neck: 72, overallConformation: 66 },
  gaitScores: { walk: 60, trot: 62, canter: 64, gallop: 66, gaiting: null },
  currentTitle: null,
  titlePoints: 0,
  breedingValueBoost: 0,
  offspring: [{ id: 120, name: 'Little Sonata' }],
  sire: { id: 50, name: 'Midnight Ledger' },
  dam: null,
  owner: { username: 'Alder Hollow' },
  isOwn: false,
  stud: { mode: 'public', fee: 500 },
  forSale: false,
  salePrice: null,
};

export const care = {
  horseId: 7,
  horseName: 'Thunder',
  bond: 40,
  lastGroomedAt: null,
  groomedToday: false,
  canGroomToday: true,
  refusal: null,
  groom: { id: 1, name: 'Hazel Brook' },
  foal: null,
};

const ancestor = (id: number, name: string, depth: number): object | null =>
  depth === 0
    ? null
    : {
        id,
        name,
        sex: id % 2 ? 'Mare' : 'Stallion',
        breed: 'American Saddlebred',
        colorName: 'Liver Chestnut',
        shade: 'dark',
        dateOfBirth: born(200),
        imageUrl: null,
        title: id % 3 ? null : 'Champion',
        hallOfFame: id % 4 === 0,
        sire: ancestor(id * 2, `Evening Constellation ${id * 2}`, depth - 1),
        dam: ancestor(id * 2 + 1, `Whisperwillow ${id * 2 + 1}`, depth - 1),
      };

const scores = {
  head: 70,
  neck: 72,
  shoulders: 68,
  back: 75,
  hindquarters: 81,
  legs: 66,
  hooves: 59,
  topline: 73,
  overallConformation: 71,
};
const disciplines = ['Dressage', 'Show Jumping', 'Western Pleasure', 'Combined Driving'];
const show = (showId: number, more: object) => ({
  showId,
  showName: 'Moonlit Dressage Classic',
  competitionType: { showType: 'ridden', discipline: 'Dressage' },
  status: 'completed',
  date: born(showId),
  placement: null,
  horsePointsAwarded: null,
  winnings: null,
  statGain: null,
  conformationAward: null,
  ...more,
});

/** Everything the twelve sections of an own horse read; a test puts its own in place. */
export const usualAnswers = (horse: object = {}): HorseAnswers => ({
  '/auth/profile': {
    user: {
      id: 'player-1',
      username: 'starlight',
      email: 'player@example.com',
      emailVerified: true,
      completedOnboarding: true,
      onboardingStep: 10,
      welcomeSeen: true,
      stableName: 'Starlight Meadows',
      level: 18,
      money: 12450,
      role: 'user',
    },
  },
  '/horses/7': { ...thunder, ...horse },
  '/horses/50': { ...thunder, id: 50, name: 'Midnight Ledger', sireId: null, damId: null },
  '/horses/99/visit': visited,
  '/horses/7/competition-history': (route) =>
    json(route, {
      horseId: 7,
      horseName: 'Thunder',
      statistics: { wins: 12, secondPlaces: 3, thirdPlaces: 1, totalPrizeMoney: 12500 },
      competitions: [],
      pageInfo: { nextCursor: null, hasMore: false },
    }),
  '/horses/7/xp': {
    horseId: 7,
    horseName: 'Thunder',
    currentXP: 2350,
    availableStatPoints: 2,
    nextStatPointAt: 3000,
    xpToNextStatPoint: 650,
    pointsPerStatPoint: 1000,
  },
  '/competition/active-types/7': { activeDisciplineTypes: ['Dressage', 'Show Jumping'] },
  '/grooms/care/7': care,
  '/trainers/assignments': [
    {
      id: 1,
      trainerId: 1,
      trainerName: 'Alice Thornton',
      horseId: 7,
      isActive: true,
      trainerSessionRate: 1250,
    },
  ],
  '/riders/user/player-1': [],
  '/riders/assignments': [],
  '/horses/7/overview': {
    lastShod: born(3),
    lastTrainedAt: born(8),
    lastGroomed: born(1),
    canTrainNow: true,
    canGroomToday: true,
  },
  '/hall-of-fame/horses/7': { canNominate: true, nominated: false, inducted: false },
  '/horses/7/staff-familiarity': { relationships: [] },
  '/horses/7/discipline-scores': {
    disciplines: disciplines.map((discipline, index) => ({
      discipline,
      score: 90 - index * 7,
      level: 4,
    })),
  },
  '/training/status/7': disciplines.map((discipline) => ({
    discipline,
    score: 40,
    expectedDisciplineGain: 5,
    nextEligibleDate: null,
    eligible: true,
  })),
  '/horses/7/conformation': {
    horseId: 7,
    horseName: 'Thunder',
    breedId: 3,
    conformationScores: scores,
  },
  '/breeds/3/conformation-averages': {
    breedId: '3',
    breedName: 'American Saddlebred',
    averages: { ...scores, legs: 72 },
  },
  '/horses/7/gaits': {
    horseId: 7,
    horseName: 'Thunder',
    breedId: 3,
    gaitScores: {
      walk: 78,
      trot: 86,
      canter: 72,
      gallop: 64,
      gaiting: [
        { name: 'Slow Gait', score: 81 },
        { name: 'Rack', score: 88 },
      ],
    },
  },
  '/horses/7/genetics': null,
  '/traits/horse/7': {
    traits: {
      positive: [
        {
          name: 'eagerLearner',
          isNew: false,
          definition: { label: 'Eager Learner', type: 'positive', description: 'Quick to learn.' },
        },
      ],
      negative: [],
      dormant: [],
      hiddenCount: 3,
    },
  },
  '/horses/7/prestige': {
    horseId: 7,
    total: 120,
    byType: [{ showType: 'ridden', discipline: 'Dressage', prestige: 120 }],
    shows: [],
  },
  '/competition/results/horse/7': (route) =>
    json(route, {
      success: true,
      data: [
        show(2, { placement: 1, horsePointsAwarded: 10, winnings: 500 }),
        show(3, { showName: 'Harvest Moon Steeplechase', placement: 4 }),
      ],
      pagination: {
        currentPage: 1,
        pageSize: 50,
        totalRecords: 2,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    }),
  '/horses/7/pedigree': {
    ...ancestor(1, 'Thunder', 6),
    sire: ancestor(50, 'Midnight Ledger', 5),
  },
  '/horses/7/offspring': [
    { id: 120, name: 'Little Sonata' },
    { id: 121, name: 'Moonflower of the Quiet Silver River Bay' },
  ],
  '/stable-home': { enteredShows: [], breedableMareIds: [] },
  '/custom-barns': { slots: 0, horses: [], barns: [] },
});

/** The waiting page, or the page the game serves at /horses/:id today (Equoria-mz0at.16). */
export type HorsePageShown = 'waiting' | 'today';

/** The waiting page in the place of today's, by the two lines Equoria-mz0at.5 will change. */
async function putTheWaitingPageIn(page: Page) {
  await page.route('**/src/pages/HorseDetailPage.tsx*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: "export { default } from '/src/pages/horse-detail/HorsePage.tsx';",
    })
  );
  await page.route('**/src/components/layout/DashboardLayout.tsx*', async (route) => {
    const served = await route.fetch();
    const source = await served.text();
    const body = source.replace(
      /(function groundOf\((\w+)\) \{)/,
      '$1 if (/^\\/horses\\/\\d+\\/?$$/.test($2)) return "var(--horse-page-ground)";'
    );
    if (body === source) throw new Error('DashboardLayout has no groundOf to change');
    await route.fulfill({ response: served, body });
  });
}

/** The game with its answers in place; go to an address after it. */
export async function horsePageApp(
  page: Page,
  answers: HorseAnswers,
  shown: HorsePageShown = 'waiting'
) {
  if (shown === 'waiting') await putTheWaitingPageIn(page);
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api(\/v1)?/, '');
    const method = route.request().method();
    const own = answers[`${method} ${path}`];
    const answer = own === undefined && method === 'GET' ? answers[path] : own;
    if (typeof answer === 'function') return answer(route);
    if (path.endsWith('/csrf-token')) return json(route, { csrfToken: 'token' });
    if (answer === undefined) return refuse(404, 'Horse not found')(route);
    return json(route, { success: true, data: answer });
  });
}

/** A coat with a white pattern: the longest of these needs the most lines. */
const patternedCoats = [
  { colorName: 'Chestnut', shade: 'dark', whitePattern: 'Sabino' },
  { colorName: 'Liver Chestnut', shade: 'light', whitePattern: 'Sabino Splash' },
  { colorName: 'Smoky Black', shade: 'standard', whitePattern: 'Splash White' },
  { colorName: 'Dark Seal Brown', shade: 'dark', whitePattern: 'Tovero' },
  { colorName: 'Silver Buckskin', shade: 'light', whitePattern: 'Tobiano' },
];

const patterned = (id: number, depth: number): object | null =>
  depth === 0
    ? null
    : {
        ...(ancestor(
          id,
          id % 2 ? `Whisperwillow ${id}` : `Evening Constellation ${id}`,
          1
        ) as object),
        ...patternedCoats[id % patternedCoats.length],
        sire: patterned(id * 2, depth - 1),
        dam: patterned(id * 2 + 1, depth - 1),
      };

/** The usual answers, with five generations of patterned horses behind Thunder. */
export const patternedAnswers = (): HorseAnswers => ({
  ...usualAnswers(),
  '/horses/7/pedigree': { ...(patterned(1, 6) as object), name: 'Thunder', sex: 'Stallion' },
});
