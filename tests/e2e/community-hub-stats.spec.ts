/**
 * Community hub stats — real election badge and real numbers (Equoria-m00gp,
 * from Equoria-r4cyk).
 *
 * r4cyk replaced the hub's stub literals: every stat is backed by a real query
 * and rendered four-state, and the Clubs card's "Elections open" badge is gated
 * on real election state (GET /api/v1/clubs/elections/open-count). This spec
 * proves both from a player's seat against the real backend:
 *   1. a player whose club has a genuinely open election sees the badge;
 *   2. a player in no club does not;
 *   3. no stat is left as a permanent loading placeholder, and the club counts
 *      shown are the counts in the real GET /api/v1/clubs payload;
 *   4. offline, the hub ends in the shared error bar with Try again — never a
 *      stat that loads forever — and recovers once the network is back (owner
 *      ruling 2026-10-23, option a). The failure is a genuinely unreachable
 *      network (context.setOffline), not an intercepted response.
 *
 * Each player is registered and onboarded over the real API
 * (fixtures/seededPlayer.ts). No player route creates a club
 * (chat-1224-club-founding, Equoria-nsgsk), starts a vote (Q-DESK-1002) or
 * deletes a club, so fixtures/clubs.ts writes the club, led by the player, and
 * its open vote, and removes exactly that club afterwards. No route interception, no bypass headers.
 */
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { createSeededPlayerSession, type SeededPlayerSession } from './fixtures/seededPlayer';
import { createLedClub, openClubVote, removeClub } from './fixtures/clubs';

type ClubMember = { player: SeededPlayerSession; clubId: number };

type HubWorkers = { member: ClubMember; outsider: SeededPlayerSession; twoThreads: void };

const test = base.extend<object, HubWorkers>({
  // Equoria-eddrc: a single thread reads "Active thread". The labels looked for
  // below are plural, so the board holds at least two before any of them is read.
  twoThreads: [
    async ({ outsider }, use) => {
      for (const title of ['Hub stats first thread', 'Hub stats second thread']) {
        const res = await outsider.request.post('/api/v1/forum/threads', {
          data: { section: 'general', title, content: 'Written by the community hub stats spec.' },
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': outsider.csrfToken },
        });
        expect(res.status(), `POST /api/v1/forum/threads: ${await res.text()}`).toBe(201);
      }
      await use();
    },
    { scope: 'worker', auto: true },
  ],
  member: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      let clubId: number | undefined;
      try {
        clubId = await createLedClub(
          player.userId,
          `E2E Hub Club ${player.username}`.slice(0, 100)
        );

        await openClubVote(clubId);

        await use({ player, clubId });
      } finally {
        try {
          if (clubId !== undefined) {
            await removeClub(clubId);
          }
        } finally {
          await player.context.close();
        }
      }
    },
    { scope: 'worker' },
  ],
  outsider: [
    async ({ browser }, use) => {
      const player = await createSeededPlayerSession(browser);
      await use(player);
      await player.context.close();
    },
    { scope: 'worker' },
  ],
});

type ClubsPayload = { data?: { clubs?: Array<{ type: string }> } };

/** Open /community as `player`; returns the page and the real clubs payload it read. */
async function openHub(player: SeededPlayerSession): Promise<{ page: Page; clubs: ClubsPayload }> {
  const page = await player.context.newPage();
  const clubsRes = page.waitForResponse(
    (resp) =>
      new URL(resp.url()).pathname === '/api/v1/clubs' &&
      resp.request().method() === 'GET' &&
      resp.status() === 200,
    { timeout: 30000 }
  );
  const electionsRes = page.waitForResponse(
    (resp) =>
      resp.url().includes('/api/v1/clubs/elections/open-count') &&
      resp.request().method() === 'GET' &&
      resp.status() === 200,
    { timeout: 30000 }
  );
  await page.goto('/community', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Community' }).first()).toBeVisible({
    timeout: 20000,
  });
  const clubs = (await (await clubsRes).json()) as ClubsPayload;
  await electionsRes;
  return { page, clubs };
}

/** The value rendered above a stat label inside a hub card. */
function statValue(card: Locator, label: string): Locator {
  return card.getByText(label, { exact: true }).locator('xpath=preceding-sibling::div[1]');
}

/** Equoria-o48bz: the name a count of `count` is shown under. */
function nameFor(count: number, one: string): string {
  return count === 1 ? one : `${one}s`;
}

type HallPayload = {
  data: { rounds: Array<{ nominees: unknown[] }>; inductees: unknown[] };
};

async function expectRealClubCounts(page: Page, clubs: ClubsPayload): Promise<void> {
  const rows = clubs.data?.clubs ?? [];
  const discipline = rows.filter((c) => c.type === 'discipline').length;
  const breed = rows.filter((c) => c.type === 'breed').length;
  const card = page.getByTestId('community-card-clubs');
  await expect(statValue(card, nameFor(discipline, 'Discipline club'))).toHaveText(
    String(discipline)
  );
  await expect(statValue(card, nameFor(breed, 'Breed club'))).toHaveText(String(breed));
}

async function expectNoPendingStats(page: Page): Promise<void> {
  // Every card stat settles: no loading placeholder (role="status") remains
  // and none of them is the error marker.
  const cards = page.locator('[data-testid^="community-card-"]');
  await expect(cards.first()).toBeVisible({ timeout: 15000 });
  await expect(cards.locator('[role="status"]')).toHaveCount(0, { timeout: 20000 });
  await expect(page.getByTestId('community-stats-error')).toHaveCount(0);
  // Owner rulings 2026-10-28 (Equoria-vb1n0): the Hall of Fame card counts this
  // week's Nominees beside its Inductees. Old contract: it showed the retired
  // horses' "Total wins", which the hub no longer renders.
  // Conversations stays plural: nobody writes to these newly registered players.
  for (const label of ['Active threads', 'Unread', 'Conversations']) {
    await expect(statValue(page.locator('body'), label)).toHaveText(/^\d+$/);
  }
  // Equoria-o48bz: other specs may leave one nominee or inductee behind, so the
  // real Hall of Fame says which number, and which name, the card must show.
  const res = await page.request.get('/api/v1/hall-of-fame');
  expect(res.ok(), `GET /api/v1/hall-of-fame returned ${res.status()}`).toBe(true);
  const { data } = (await res.json()) as HallPayload;
  const nominees = data.rounds.reduce((sum, round) => sum + round.nominees.length, 0);
  for (const [count, one] of [
    [data.inductees.length, 'Inductee'],
    [nominees, 'Nominee'],
  ] as const) {
    await expect(statValue(page.locator('body'), nameFor(count, one))).toHaveText(String(count));
  }
}

test.describe('Community hub stats (Equoria-m00gp)', () => {
  test('a player whose club has an open election sees the Elections open badge', async ({
    member,
  }) => {
    const { page, clubs } = await openHub(member.player);
    try {
      const clubsCard = page.getByTestId('community-card-clubs');
      await expect(clubsCard.getByText('Elections open', { exact: true })).toBeVisible({
        timeout: 15000,
      });
      await expectNoPendingStats(page);
      await expectRealClubCounts(page, clubs);
    } finally {
      await page.close();
    }
  });

  test('a player in no club sees no badge, and every stat is a real number', async ({
    outsider,
  }) => {
    const { page, clubs } = await openHub(outsider);
    try {
      await expectNoPendingStats(page);
      await expectRealClubCounts(page, clubs);
      await expect(
        page.getByTestId('community-card-clubs').getByText('Elections open', { exact: true })
      ).toHaveCount(0);
    } finally {
      await page.close();
    }
  });

  test('offline, the hub shows the error bar with Try again instead of endless loading, then recovers', async ({
    outsider,
  }) => {
    // Owner ruling 2026-10-23 (Equoria-m00gp, option a). A real player path: she
    // opens the hub online (route chunk loaded), steps into Clubs, comes back
    // after the hub's cached reads have expired (React Query's 5-minute gcTime,
    // advanced with Playwright's clock) while her connection is down. The hub
    // must fetch again, against a genuinely unreachable network — no route
    // interception — and end in the error bar, never a stat that loads forever.
    test.setTimeout(90_000);
    const page = await outsider.context.newPage();
    try {
      await page.clock.install();
      const firstClubsOk = page.waitForResponse(
        (resp) =>
          new URL(resp.url()).pathname === '/api/v1/clubs' &&
          resp.request().method() === 'GET' &&
          resp.status() === 200,
        { timeout: 30000 }
      );
      await page.goto('/community', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Community' }).first()).toBeVisible({
        timeout: 20000,
      });
      await firstClubsOk;
      await expectNoPendingStats(page);

      // Into Clubs (same document), time passes, the network drops, and back.
      await page.getByTestId('community-card-clubs').click();
      await expect(page).toHaveURL(/\/clubs$/);
      // Equoria-mfk3n: the URL changes before React commits the lazy Clubs
      // page, and until it does the hub stays mounted. When the Clubs chunk was
      // slow, goBack landed while the hub was still mounted: it never remounted,
      // refetched nothing and kept its cached numbers (the flake). Wait until
      // Clubs is really on screen and the hub is gone, so the hub's reads are
      // unobserved and their gcTime timers are running when the clock jumps.
      await expect(page.getByTestId('club-tabs')).toBeVisible({ timeout: 20000 });
      await expect(page.getByTestId('community-card-clubs')).toHaveCount(0);
      await page.clock.fastForward('06:00');
      await outsider.context.setOffline(true);
      await page.goBack();
      await expect(page).toHaveURL(/\/community$/);

      // The shared error bar with Try again; no stat is left loading, and the
      // failed ones show the honest "—", not a number. (Threads and
      // conversations are read only by the hub, so their cache has expired;
      // the HUD keeps its own unread count warm, so that stat is not pinned.)
      const errorBar = page.getByTestId('community-stats-error');
      await expect(errorBar).toBeVisible({ timeout: 30000 });
      await expect(errorBar.getByRole('alert')).toBeVisible();
      const tryAgain = errorBar.getByRole('button', { name: 'Try again' });
      await expect(tryAgain).toBeVisible();
      const cards = page.locator('[data-testid^="community-card-"]');
      await expect(cards.locator('[role="status"]')).toHaveCount(0, { timeout: 30000 });
      for (const label of ['Active threads', 'Conversations']) {
        await expect(statValue(page.locator('body'), label)).toHaveText('—');
      }

      // Back online, Try again re-reads what failed (the threads read is the
      // hub's own, so it certainly failed): real numbers, no error bar.
      const threadsOk = page.waitForResponse(
        (resp) =>
          new URL(resp.url()).pathname === '/api/v1/forum/threads' &&
          resp.request().method() === 'GET' &&
          resp.status() === 200,
        { timeout: 30000 }
      );
      await outsider.context.setOffline(false);
      await tryAgain.click();
      await threadsOk;
      await expect(errorBar).toHaveCount(0, { timeout: 20000 });
      await expectNoPendingStats(page);
      const clubsRes = await outsider.request.get('/api/v1/clubs');
      expect(clubsRes.ok(), `GET /api/v1/clubs returned ${clubsRes.status()}`).toBe(true);
      await expectRealClubCounts(page, (await clubsRes.json()) as ClubsPayload);
    } finally {
      await outsider.context.setOffline(false);
      await page.close();
    }
  });
});
