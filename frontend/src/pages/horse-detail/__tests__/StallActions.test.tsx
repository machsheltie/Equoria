/**
 * The stall's five buttons and three tags (Equoria-mz0at.4): what each says and
 * where it goes, and the lines beside them that say why one is off or was
 * refused. Real hooks and apiClient; MSW only at the HTTP boundary.
 */

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CareStatus } from '@/lib/api/groomCare';
import { server } from '@/test/msw/server';
import type { Horse } from '../HorseDetailPageTypes';
import StallActions from '../StallActions';
import StallGroomAction from '../StallGroomAction';

const horseId = 7;
const horseWith = (overrides: Partial<Horse> = {}) =>
  ({
    id: horseId,
    name: 'Thunder',
    age: 5,
    forSale: false,
    lastFedDate: null,
    equippedFeedType: 'basic',
    feedHealth: 'good',
    ...overrides,
  }) as unknown as Horse;

const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const refused = (status: number, data?: object) =>
  HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT', data }, { status });

const care: CareStatus = {
  horseId,
  horseName: 'Thunder',
  bond: 35,
  lastGroomedAt: null,
  groomedToday: false,
  canGroomToday: true,
  refusal: null,
  groom: { id: 7, name: 'Hazel Brook' },
  foal: null,
};
const groomed: CareStatus = { ...care, groomedToday: true, canGroomToday: false };
const foalCare: CareStatus = {
  ...care,
  foal: {
    day: 4,
    band: { id: 'socialEnvironment', label: 'Socialization', firstDay: 3, lastDay: 4 },
    activities: [
      { id: 'leading', label: 'Leading' },
      { id: 'tyingPractice', label: 'Tying' },
    ],
    groomedDays: [],
    todaysActivity: null,
  },
};
const nextTraining = '2099-12-30T20:57:00Z';

const stubCare = (status: CareStatus) =>
  server.use(http.get('*/api/v1/grooms/care/:horseId', () => ok(status)));

function stubTraining({ fee = 1250, nextEligibleDate = null as string | null } = {}) {
  const trainer = { trainerId: 10, trainerName: 'Alice', trainerSessionRate: fee };
  server.use(
    http.get('*/api/v1/trainers/assignments', () =>
      ok(fee ? [{ id: 5, horseId, isActive: true, ...trainer }] : [])
    ),
    http.get('*/api/v1/training/status/:horseId', () =>
      ok([{ discipline: 'Dressage', nextEligibleDate }])
    )
  );
}

beforeEach(() => {
  stubCare(care);
  stubTraining();
});

const bringIntoView = Element.prototype.scrollIntoView;
afterEach(() => {
  Element.prototype.scrollIntoView = bringIntoView;
});

const Where = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
};

function renderIn(ui: React.ReactElement, address = '/horses/7') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[address]}>
        {ui}
        <Where />
      </MemoryRouter>
    </QueryClientProvider>
  );
  /** Every read has answered and the buttons have settled. */
  return () => waitFor(() => expect(client.isFetching()).toBe(0));
}

async function renderActions(horse: Partial<Horse> = {}, address?: string) {
  const handlers = { onAssignRider: vi.fn(), onListForSale: vi.fn(), refetch: vi.fn() };
  const settled = renderIn(<StallActions horse={horseWith(horse)} {...handlers} />, address);
  await settled();
  return handlers;
}

const press = (testId: string) => fireEvent.click(screen.getByTestId(testId));
const notes = () => screen.getByTestId('stall-action-notes');

describe('StallActions: the five buttons and three tags', () => {
  it('stand in the order of the picture, buttons first', async () => {
    await renderActions();
    const buttons = within(screen.getByTestId('horse-action-bar')).getAllByRole('button');
    expect(buttons.map((button) => button.dataset.testid)).toEqual([
      'action-feed',
      'action-groom-horse',
      'action-train',
      'action-equip',
      'action-enter-competition',
      'action-shoe-horse',
      'action-assign-rider',
      'action-list-for-sale',
    ]);
  });

  it.each([
    ['action-train', 'Train Horse 1,250 EQ', '/training?horseId=7'],
    ['action-equip', 'Tack: Equip', '/horses/7/equip'],
    ['action-enter-competition', 'Show: Enter Competition', '/competitions?horseId=7'],
    ['action-shoe-horse', 'Shoe Horse', '/farrier?horseId=7'],
  ])('%s says "%s" and goes to its page', async (testId, name, target) => {
    await renderActions();
    expect(screen.getByTestId(testId)).toHaveAccessibleName(name);
    press(testId);
    expect(screen.getByTestId('where')).toHaveTextContent(target);
  });

  it('Assign Rider and List for Sale open what the page gives them', async () => {
    const { onAssignRider, onListForSale } = await renderActions();
    press('action-assign-rider');
    press('action-list-for-sale');
    expect(onAssignRider).toHaveBeenCalledOnce();
    expect(onListForSale).toHaveBeenCalledOnce();
  });

  it('without a groom or a trainer offers to assign them', async () => {
    stubCare({ ...care, groom: null, canGroomToday: false });
    stubTraining({ fee: 0 });
    await renderActions();
    expect(screen.queryByTestId('action-groom-horse')).not.toBeInTheDocument();
    expect(screen.getByTestId('action-train')).toHaveAccessibleName('Assign Trainer');
    press('action-train');
    expect(screen.getByTestId('where')).toHaveTextContent('/trainers?horseId=7');
    expect(screen.getByTestId('action-assign-groom')).toHaveAccessibleName('Assign Groom');
    press('action-assign-groom');
    expect(screen.getByTestId('where')).toHaveTextContent('/grooms?horseId=7');
  });

  it('while she rests, Train names the day, shows it beside the buttons, and no price', async () => {
    stubTraining({ nextEligibleDate: nextTraining });
    await renderActions();
    const day = 'Can train Wednesday, December 30 at 3:57 PM EST';
    expect(screen.getByTestId('action-train')).toHaveAccessibleName(`Train: ${day}`);
    expect(notes()).toHaveTextContent(`Train: ${day}`);
    expect(screen.getByTestId('horse-action-bar')).not.toHaveTextContent('1,250');
    press('action-train');
    expect(screen.getByTestId('where')).toHaveTextContent('/training?horseId=7');
  });

  it.each([1250, 0])('at 21 there is no Train button (trainer fee %i)', async (fee) => {
    stubTraining({ fee, nextEligibleDate: nextTraining });
    await renderActions({ age: 21, inFoalSinceDate: '2026-12-20T00:00:00Z' });
    expect(screen.queryByTestId('action-train')).not.toBeInTheDocument();
    expect(screen.getByTestId('horse-action-bar')).not.toHaveTextContent(/Train|1,250/);
    expect(notes()).not.toHaveTextContent('Trains and enters ridden shows from age 3.');
    press('action-enter-competition');
    expect(screen.getByTestId('where')).toHaveTextContent('/competitions?horseId=7');
    expect(screen.getByTestId('where').textContent).not.toContain('tab=conformation');
  });

  it.each([
    [0, 1250],
    [0, 0],
    [2, 1250],
    [2, 0],
  ])(
    'at age %i (trainer fee %i) hides Train/Assign Trainer, notes age 3, and sends Show to Conformation',
    async (age, fee) => {
      stubTraining({ fee });
      await renderActions({ age });
      expect(screen.queryByTestId('action-train')).not.toBeInTheDocument();
      expect(screen.getByTestId('horse-action-bar')).not.toHaveTextContent(/Assign Trainer|1,250/);
      const note = within(notes()).getByText('Trains and enters ridden shows from age 3.');
      expect(note).not.toHaveAttribute('aria-hidden', 'true');
      press('action-enter-competition');
      expect(screen.getByTestId('where')).toHaveTextContent(
        '/competitions?horseId=7&tab=conformation'
      );
    }
  );

  it.each([
    [3, 1250, 'Train Horse 1,250 EQ'],
    [3, 0, 'Assign Trainer'],
    [20, 1250, 'Train Horse 1,250 EQ'],
    [undefined, 1250, 'Train Horse 1,250 EQ'],
    [undefined, 0, 'Assign Trainer'],
  ] as const)(
    'at age %s (trainer fee %i) keeps Train offer (%s) and plain Show link',
    async (age, fee, accessibleName) => {
      stubTraining({ fee });
      await renderActions({ age: age as unknown as number });
      expect(screen.getByTestId('action-train')).toHaveAccessibleName(accessibleName);
      expect(notes()).not.toHaveTextContent('Trains and enters ridden shows from age 3.');
      press('action-enter-competition');
      expect(screen.getByTestId('where')).toHaveTextContent('/competitions?horseId=7');
      expect(screen.getByTestId('where').textContent).not.toContain('tab=conformation');
    }
  );

  // Equoria-bopjj: the server refuses a rider under 3 (Equoria-y2ksc).
  it.each([0, 2])('at age %i offers no Assign Rider', async (age) => {
    await renderActions({ age });
    expect(screen.queryByTestId('action-assign-rider')).not.toBeInTheDocument();
    expect(screen.getByTestId('horse-action-bar')).not.toHaveTextContent('Assign Rider');
    expect(screen.getByTestId('action-shoe-horse')).toBeInTheDocument();
    expect(screen.getByTestId('action-list-for-sale')).toBeInTheDocument();
  });

  it.each([3, 20, 21, undefined])('at age %s keeps Assign Rider', async (age) => {
    const { onAssignRider } = await renderActions({ age: age as unknown as number });
    press('action-assign-rider');
    expect(onAssignRider).toHaveBeenCalledOnce();
  });

  it('Feed feeds her, and Delist takes her off the market and reads her again', async () => {
    const calls: string[] = [];
    let answerFeed = () => {};
    server.use(
      http.post('*/api/v1/horses/:id/feed', async ({ params }) => {
        calls.push(`feed ${params.id}`);
        await new Promise<void>((resolve) => (answerFeed = resolve));
        return ok({ skipped: true, horse: { id: horseId } });
      }),
      http.delete('*/api/v1/marketplace/list/:horseId', ({ params }) => {
        calls.push(`delist ${params.horseId}`);
        return ok({});
      })
    );
    const { refetch } = await renderActions({ forSale: true });

    press('action-feed');
    const feed = screen.getByTestId('action-feed');
    await waitFor(() => expect(feed).toHaveAccessibleName('Feeding…'));
    expect(feed).toBeDisabled();
    await waitFor(() => expect(calls).toEqual(['feed 7']));
    answerFeed();
    await waitFor(() => expect(feed).toBeEnabled());

    expect(screen.queryByTestId('action-list-for-sale')).not.toBeInTheDocument();
    expect(screen.getByTestId('action-delist')).toHaveAccessibleName('Delist');
    press('action-delist');
    await waitFor(() => expect(refetch).toHaveBeenCalledOnce());
    expect(calls).toEqual(['feed 7', 'delist 7']);
  });
});

describe('StallActions: why a button is off', () => {
  it.each([
    ['no feed', { equippedFeedType: null }, 'No feed chosen yet. Open Tack to choose one.'],
    [
      'fed today',
      { feedHealth: 'Excellent', lastFedDate: new Date().toISOString() },
      'Fed today. Available again at midnight Eastern time.',
    ],
    ['retired', { feedHealth: 'retired' }, 'Retired.'],
  ])('%s: the reason stands beside Feed and belongs to it', async (_name, horse, reason) => {
    await renderActions(horse as Partial<Horse>);
    const feed = screen.getByTestId('action-feed');
    expect(feed).toBeDisabled();
    expect(feed).toHaveAccessibleDescription(`Feed: ${reason}`);
    expect(feed).toHaveAttribute('title', reason);
    expect(within(notes()).getByText(reason)).toBeInTheDocument();
    // A reason is no alarm.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a retired mare in foal can be fed', async () => {
    await renderActions({ feedHealth: 'retired', inFoalSinceDate: '2026-12-20T17:00:00Z' });
    expect(screen.getByTestId('action-feed')).toBeEnabled();
  });

  it('groomed today: the button and the line beside it say so', async () => {
    stubCare(groomed);
    await renderActions();
    const groom = await screen.findByRole('button', { name: 'Groomed Today' });
    expect(groom).toBeDisabled();
    expect(groom).toHaveAccessibleDescription('Groom: Groomed today. Come back tomorrow.');
    expect(notes()).toContainElement(screen.getByText('Groomed today. Come back tomorrow.'));
  });

  it('with nothing to say there is no line', async () => {
    await renderActions();
    expect(screen.getByTestId('action-groom-horse')).toBeEnabled();
    expect(screen.getByTestId('action-groom-horse')).toHaveAccessibleName('Groom Horse');
    expect(notes()).toHaveTextContent('');
    expect(screen.getByTestId('action-feed')).not.toHaveAttribute('aria-describedby');
  });
});

describe('StallActions: while a press is on its way', () => {
  it.each([
    ['action-groom-horse', 'post', '*/api/v1/grooms/care/:horseId/groom'],
    ['action-delist', 'delete', '*/api/v1/marketplace/list/:horseId'],
  ] as const)(
    '%s is off and busy, and a second press sends nothing',
    async (testId, method, url) => {
      let sent = 0;
      server.use(
        http[method](url, () => {
          sent += 1;
          return new Promise<Response>(() => {});
        })
      );
      await renderActions({ forSale: true });
      press(testId);
      const button = screen.getByTestId(testId);
      await waitFor(() => expect(button).toBeDisabled());
      expect(button).toHaveAttribute('aria-busy', 'true');
      press(testId);
      await waitFor(() => expect(sent).toBe(1));
    }
  );
});

describe('StallActions: refusals', () => {
  it.each([
    [
      'action-feed',
      "Feed: That horse couldn't be fed. It may already have been fed today, or its feed may have run out. Open Tack to choose feed, or buy more, and try again.",
    ],
    ['action-groom-horse', 'Groom: The groom cannot work right now.'],
    ['action-delist', "Delist: That horse isn't listed for sale any more."],
  ])('%s says why beside its own word', async (testId, words) => {
    server.use(
      http.post('*/api/v1/horses/:id/feed', () => refused(400)),
      http.post('*/api/v1/grooms/care/:horseId/groom', () =>
        refused(400, { code: 'groomCannotWork' })
      ),
      http.delete('*/api/v1/marketplace/list/:horseId', () => refused(400))
    );
    const brought: Element[] = [];
    Element.prototype.scrollIntoView = function bring(this: Element) {
      brought.push(this);
    };
    await renderActions({ forSale: true });
    press(testId);

    const alert = await within(notes()).findByRole('alert');
    expect(alert).toHaveTextContent(words);
    expect(screen.getByTestId(testId)).toHaveAccessibleDescription(words);
    expect(document.body).not.toHaveTextContent(/RAW-SERVER-TEXT|groomCannotWork/);
    expect(brought, 'the refusal is brought into view').toEqual([alert]);
  });

  it('a care read that fails says so once, with Try Again', async () => {
    let reads = 0;
    server.use(
      http.get('*/api/v1/grooms/care/:horseId', () => {
        reads += 1;
        return reads === 1 ? refused(500) : ok(care);
      })
    );
    await renderActions();
    expect(within(notes()).getAllByText('Groom:')).toHaveLength(1);
    expect(notes()).not.toHaveTextContent('Care status could not be read.');
    expect(screen.getByTestId('action-groom-horse')).toBeDisabled();

    press('groom-status-retry');
    await waitFor(() => expect(screen.getByTestId('action-groom-horse')).toBeEnabled());
    expect(notes()).toHaveTextContent('');
  });
});

describe("StallActions: a foal's activities", () => {
  it('open on Groom, close on Escape with the focus back on Groom, and groom', async () => {
    const chosen: unknown[] = [];
    let tended = false;
    server.use(
      http.get('*/api/v1/grooms/care/:horseId', () =>
        ok(tended ? { ...groomed, foal: foalCare.foal } : foalCare)
      ),
      http.post('*/api/v1/grooms/care/:horseId/groom', async ({ request }) => {
        chosen.push(await request.json());
        tended = true;
        return ok({ ...groomed, foal: foalCare.foal });
      })
    );
    await renderActions();
    const groom = screen.getByTestId('action-groom-horse');
    expect(groom).toHaveAttribute('aria-expanded', 'false');

    press('action-groom-horse');
    expect(groom).toHaveAttribute('aria-expanded', 'true');
    const list = screen.getByRole('group', { name: "Today's activity for Thunder" });
    expect(list).toHaveTextContent('Day 4, Socialization. Choose today’s activity:');

    const tying = within(list).getByRole('button', { name: 'Tying' });
    tying.focus();
    fireEvent.keyDown(tying, { key: 'Escape' });
    expect(screen.queryByTestId('groom-activity-picker')).not.toBeInTheDocument();
    expect(groom).toHaveFocus();
    expect(chosen).toEqual([]);

    press('action-groom-horse');
    fireEvent.click(screen.getByRole('button', { name: 'Tying' }));
    expect(await screen.findByRole('button', { name: 'Groomed Today' })).toBeDisabled();
    expect(chosen).toEqual([{ activity: 'tyingPractice' }]);
    expect(screen.queryByTestId('groom-activity-picker')).not.toBeInTheDocument();
  });
});

describe("StallActions: a foal's list", () => {
  it('closes on Escape on the Groom button itself', async () => {
    stubCare(foalCare);
    await renderActions();
    press('action-groom-horse');
    expect(screen.getByTestId('groom-activity-picker')).toBeInTheDocument();
    const groom = screen.getByTestId('action-groom-horse');
    groom.focus();
    fireEvent.keyDown(groom, { key: 'Escape' });
    expect(screen.queryByTestId('groom-activity-picker')).not.toBeInTheDocument();
    expect(groom).toHaveFocus();
  });

  it('takes one activity: the rest are off while it is on its way', async () => {
    const chosen: unknown[] = [];
    stubCare(foalCare);
    server.use(
      http.post('*/api/v1/grooms/care/:horseId/groom', async ({ request }) => {
        chosen.push(await request.json());
        return new Promise<Response>(() => {});
      })
    );
    await renderActions();
    press('action-groom-horse');
    const activity = (name: string) => screen.getByRole('button', { name });
    fireEvent.click(activity('Leading'));
    await waitFor(() => expect(activity('Leading')).toBeDisabled());
    expect(activity('Tying')).toBeDisabled();
    fireEvent.click(activity('Leading'));
    fireEvent.click(activity('Tying'));
    await waitFor(() => expect(chosen).toEqual([{ activity: 'leading' }]));
  });
});

describe('StallGroomAction', () => {
  it('takes the focus from a #care link once the care read has answered', async () => {
    await renderActions({}, '/horses/7#care');
    await waitFor(() => expect(screen.getByTestId('action-groom-horse')).toHaveFocus());
  });

  it('alone, says its line beside the button; with a place not drawn yet, nowhere', async () => {
    stubCare(groomed);
    const line = 'Groomed today. Come back tomorrow.';
    const settled = renderIn(
      <>
        <div data-testid="alone">
          <StallGroomAction horseId={horseId} />
        </div>
        <div data-testid="waiting">
          <StallGroomAction horseId={horseId} notesHost={null} />
        </div>
      </>
    );
    await settled();
    expect(await within(screen.getByTestId('alone')).findByText(line)).toBeInTheDocument();
    expect(screen.getByTestId('waiting')).not.toHaveTextContent(line);
  });
});
