/**
 * The real game in a real browser, for stable-page.spec.ts (Equoria-7ho8q.6.13). Only
 * the server's answers are given, so that a stable can have any horses and any answer
 * can be slow or fail. stable-page-live.spec.ts has the real server.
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
      enteredShows: stable.shows ?? [],
      breedableMareIds: stable.breedableMareIds ?? [],
    }),
    '/riders/assignments': (route) => json(route, []),
    '/next-actions': data({ actions: stable.actions ?? [] }),
  };
}

/** The answer to one call of the game; undefined when there is none. */
export function answerFor(answers: AnswerMap, method: string, pathname: string) {
  const path = pathname.replace(/^\/api\/v1/, '');
  return answers[`${method} ${path}`] ?? answers[path];
}

/** The game with its answers in place; go to an address after it. */
export async function stablePageApp(page: Page, answers: AnswerMap) {
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const { pathname } = new URL(route.request().url());
    const answer = answerFor(answers, route.request().method(), pathname);
    return answer ? answer(route) : json(route, { success: false, message: 'None' }, 404);
  });
}
