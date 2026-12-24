/**
 * The real game in a real browser with the stable page at `/`, for stable-page.spec.ts
 * (Equoria-7ho8q.6.13). No route leads to the page yet, so the two lines
 * Equoria-7ho8q.6.9 will change are changed here, as the browser loads them; once that
 * has landed, only the answers are left. The server's answers are given, so that a
 * stable can have any horses and any answer can be slow or fail.
 */
import type { Page, Route } from '@playwright/test';

export interface StableAnswers {
  horses: object[];
  trainable?: object[];
  barns?: { slots: number; horses: object[]; barns: object[] };
  shows?: object[];
  breedableMareIds?: number[];
  actions?: object[];
  user?: object;
}

const player = {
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
};

const json = (route: Route, body: object, status = 200) => route.fulfill({ status, json: body });
export const failed = (route: Route) => json(route, { success: false, message: 'No' }, 500);

/** Every answer by the end of its address; a test may put its own in place of one. */
export type AnswerMap = Record<string, (_route: Route) => unknown>;

export function answersOf(stable: StableAnswers): AnswerMap {
  const data = (value: unknown) => (route: Route) => json(route, { success: true, data: value });
  return {
    '/auth/profile': data({ user: { ...player, ...stable.user } }),
    '/auth/csrf-token': (route) => json(route, { csrfToken: 'token' }),
    '/horses': (route) =>
      json(route, { success: true, data: stable.horses, pageInfo: { hasMore: false } }),
    '/training/trainable/player-1': data(stable.trainable ?? []),
    '/custom-barns': data(stable.barns ?? { slots: 0, horses: [], barns: [] }),
    '/stable-home': data({
      openings: [],
      enteredShows: stable.shows ?? [],
      breedableMareIds: stable.breedableMareIds ?? [],
    }),
    '/riders/assignments': (route) => json(route, []),
    '/next-actions': data({ actions: stable.actions ?? [] }),
  };
}

/** The game with its answers in place; go to an address after it. */
export async function stablePageApp(page: Page, answers: AnswerMap) {
  await page.route('**/src/pages/Index.tsx*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: "export { default } from '/src/pages/stable/StablePage.tsx';",
    })
  );
  await page.route('**/src/components/layout/DashboardLayout.tsx*', async (route) => {
    const served = await route.fetch();
    const source = await served.text();
    const body = source.replace(
      /(function noFullWidthPages\((\w+)\) \{\s*)return null;/,
      "$1return $2 === '/' ? 'var(--stable-night)' : null;"
    );
    if (body === source) throw new Error('DashboardLayout has no noFullWidthPages to change');
    await route.fulfill({ response: served, body });
  });
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, '');
    const answer = answers[`${route.request().method()} ${path}`] ?? answers[path];
    return answer ? answer(route) : json(route, { success: false, message: 'None' }, 404);
  });
}
