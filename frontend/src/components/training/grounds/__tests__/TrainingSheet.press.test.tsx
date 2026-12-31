/**
 * Which presses on the Training Grounds count, and where keyboard focus stays
 * (Equoria-dcpyc.12). There is no confirm step, so a press must be meant for the discipline
 * and the fee it is charged for. Real parts, hooks and apiClient; only HTTP is answered.
 */

import { useState } from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../../../test/msw/server';
import type { TrainingListHorse } from '@/lib/api/trainingGrounds';
import { HorseFinder } from '../HorseFinder';
import { TrainingSheet } from '../TrainingSheet';
import { runDayWords } from '../words';
import { base, ok, pressOnceSeen, renderWithClient, serveSheet, sheet, show } from './fixtures';

const sheetUrl = `${base}/api/v1/training-grounds/1`;
const trainUrl = `${base}/api/v1/training/train`;
const assignmentsUrl = `${base}/api/v1/trainers/assignments`;
const failed = () => HttpResponse.json({ success: false }, { status: 500 });

const trainButtons = () => screen.queryAllByRole('button', { name: /^Train Elegant Beauty in / });
const trainIn = (discipline: string, fee = 400) =>
  screen.findByRole('button', { name: `Train Elegant Beauty in ${discipline} for ${fee} EQ` });
const nameHeading = () => screen.getByRole('heading', { level: 2, name: 'Elegant Beauty' });

/** A read that is answered only when the test says so. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
}

/** Records each session sent; the first is refused because the fee is now 500, if asked. */
function serveSessions({ dearer = false } = {}) {
  const sent: unknown[] = [];
  let fee = 400;
  server.use(
    http.get(assignmentsUrl, () =>
      ok([{ id: 7, horseId: 1, isActive: true, trainerSessionRate: fee }])
    ),
    http.post(trainUrl, async ({ request }) => {
      sent.push(await request.json());
      if (!dearer || sent.length > 1) {
        return HttpResponse.json({ success: true, message: 'server words', updatedScore: 15 });
      }
      fee = 500;
      return HttpResponse.json(
        { success: false, data: { code: 'priceChanged', currentPrice: 500 } },
        { status: 409 }
      );
    })
  );
  return sent;
}

const session = (discipline: string, price = 400) => ({ horseId: 1, discipline, price });

/** Dressage has just been entered in a show, and is drawn above the others. */
const dressageEntered = () =>
  sheet({ shows: [show({ discipline: 'Dressage', standing: 15, level: 1 }), ...sheet().shows] });

describe('which presses train the horse', () => {
  /** The clock the page reads is moved by hand, so no case depends on the runner's speed. */
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const later = () => act(() => void vi.advanceTimersByTime(600));

  const finger = { pointerId: 4, pointerType: 'touch' };
  const mouse = { pointerId: 1, pointerType: 'mouse' };
  const clickOf = (button: Element, { pointerId, pointerType }: typeof finger) =>
    fireEvent(
      button,
      new PointerEvent('click', {
        bubbles: true,
        cancelable: true,
        detail: 1,
        pointerId,
        pointerType,
      })
    );

  it('not the second click of a double click', async () => {
    serveSheet(() => sheet());
    const sent = serveSessions();
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    const button = await trainIn('Saddleseat');
    later();
    fireEvent.click(button, { detail: 2 });
    expect(client.isMutating()).toBe(0);
    expect(button).toBeEnabled();
    await userEvent.click(button);
    await waitFor(() => expect(sent).toEqual([session('Saddleseat')]));
  });

  it('not a press at a new price before it can have been read; one after it, at that price', async () => {
    serveSheet(() => sheet());
    const sent = serveSessions({ dearer: true });
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    await waitFor(async () => expect(await trainIn('Saddleseat')).toBeEnabled());
    later();
    await userEvent.click(await trainIn('Saddleseat'));
    await waitFor(async () => expect(await trainIn('Saddleseat', 500)).toBeEnabled());
    const button = await trainIn('Saddleseat', 500);
    await userEvent.click(button);
    expect(client.isMutating()).toBe(0);
    expect(sent).toHaveLength(1);
    later();
    await userEvent.click(button);
    await waitFor(() => expect(sent).toEqual([session('Saddleseat'), session('Saddleseat', 500)]));
  });

  it('not a press begun before the rows moved', async () => {
    let read = sheet();
    serveSheet(() => read);
    const sent = serveSessions();
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    const button = await trainIn('Saddleseat');
    later();
    fireEvent.pointerDown(button, mouse);
    read = dressageEntered();
    await act(() => client.invalidateQueries({ queryKey: ['training', 'grounds'] }));
    expect(await screen.findByText('15 → 152')).toBeInTheDocument();
    later();
    expect(await trainIn('Saddleseat')).toBe(button);
    expect(button).toBeEnabled();
    fireEvent.pointerUp(button, mouse);
    clickOf(button, mouse);
    expect(client.isMutating()).toBe(0);
    // A press that begins and ends on the rows as they are now does count.
    fireEvent.pointerDown(button, mouse);
    fireEvent.pointerUp(button, mouse);
    clickOf(button, mouse);
    await waitFor(() => expect(sent).toEqual([session('Saddleseat')]));
  });

  it('not a press just after a line above the rows changed, which can move them', async () => {
    let fedToday = false;
    serveSheet(() => sheet({ care: { ...sheet().care, fedToday } }));
    const sent = serveSessions();
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    await trainIn('Saddleseat');
    later();
    fedToday = true;
    await act(() => client.invalidateQueries({ queryKey: ['training', 'grounds'] }));
    await screen.findByText(/^Fed · /);
    await waitFor(async () =>
      expect(await trainIn('Saddleseat')).not.toHaveAttribute('aria-disabled')
    );
    await userEvent.click(await trainIn('Saddleseat'));
    expect(client.isMutating()).toBe(0);
    expect(sent).toEqual([]);
    later();
    await userEvent.click(await trainIn('Saddleseat'));
    await waitFor(() => expect(sent).toEqual([session('Saddleseat')]));
  });

  it('not a tap that ends on a row which was not there when it began', async () => {
    let read = sheet();
    serveSheet(() => read);
    const sent = serveSessions();
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    const under = await trainIn('Saddleseat');
    later();
    fireEvent.pointerDown(under, finger);
    read = dressageEntered();
    await act(() => client.invalidateQueries({ queryKey: ['training', 'grounds'] }));
    await screen.findByText('15 → 152');
    later();
    const dressage = await trainIn('Dressage');
    // The finger's events go where it went down; its click goes to what is under it now.
    fireEvent.pointerUp(under, finger);
    clickOf(dressage, finger);
    expect(client.isMutating()).toBe(0);
    fireEvent.pointerDown(dressage, finger);
    fireEvent.pointerUp(dressage, finger);
    clickOf(dressage, finger);
    await waitFor(() => expect(sent).toEqual([session('Dressage')]));
  });

  it('not a press begun before the fee was on the button', async () => {
    serveSheet(() => sheet());
    const sent = serveSessions();
    const fee = gate();
    server.use(
      http.get(assignmentsUrl, async () => {
        await fee.opened;
        return ok([{ id: 7, horseId: 1, isActive: true, trainerSessionRate: 400 }]);
      })
    );
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    const unpriced = await screen.findByRole('button', { name: 'Train Elegant Beauty in Hunter' });
    fireEvent.pointerDown(unpriced, finger);
    fee.open();
    const button = await trainIn('Hunter');
    await waitFor(() => expect(button).toBeEnabled());
    later();
    fireEvent.pointerUp(unpriced, finger);
    clickOf(button, finger);
    expect(client.isMutating()).toBe(0);
    await userEvent.click(button);
    await waitFor(() => expect(sent).toEqual([session('Hunter')]));
  });

  it('not one made, or begun, while the horse is read again', async () => {
    serveSheet(() => sheet());
    const sent = serveSessions();
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    const button = await trainIn('Hunter');
    later();
    const read = gate();
    server.use(
      http.get(sheetUrl, async () => {
        await read.opened;
        return ok(sheet());
      })
    );
    act(() => void client.invalidateQueries({ queryKey: ['training', 'grounds'] }));
    await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'true'));
    await userEvent.click(button);
    expect(client.isMutating()).toBe(0);
    fireEvent.pointerDown(button, mouse);
    read.open();
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
    later();
    fireEvent.pointerUp(button, mouse);
    clickOf(button, mouse);
    expect(client.isMutating()).toBe(0);
    await userEvent.click(button);
    await waitFor(() => expect(sent).toEqual([session('Hunter')]));
  });
});

/**
 * A Train button can come under a finger that was tapping something else: the row that opened
 * the horse, Try Again, the tour's card. Review 5 of Equoria-dcpyc.12 saw the second tap of a
 * double tap train the horse at once; WebKit and Firefox count each tap as a first one.
 */
describe('a button that has only just come under the finger', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const finger = { pointerId: 4, pointerType: 'touch', bubbles: true };
  const down = (on: Element) => fireEvent.pointerDown(on, finger);
  const lift = (on: Element, detail = 1) => {
    fireEvent.pointerUp(on, finger);
    fireEvent(on, new PointerEvent('click', { ...finger, cancelable: true, detail }));
  };
  const tap = (on: Element, detail = 1) => {
    down(on);
    lift(on, detail);
  };
  const live = async (discipline = 'Hunter') => {
    const button = await trainIn(discipline);
    await waitFor(() => expect(button).toBeEnabled());
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
    return button;
  };

  it('takes no tap sooner than it can be read; the next one counts, however soon', async () => {
    serveSheet(() => sheet());
    const sent = serveSessions();
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    const button = await live();
    pass(280);
    tap(button);
    expect(client.isMutating()).toBe(0);
    pass(230);
    // So soon after the last one that the browser calls it a double click.
    tap(button, 2);
    await waitFor(() => expect(sent).toEqual([session('Hunter')]));
  });

  it('takes no tap begun too soon, however late the finger is lifted', async () => {
    serveSheet(() => sheet());
    const sent = serveSessions();
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    const button = await live();
    pass(280);
    down(button);
    pass(400);
    lift(button);
    expect(client.isMutating()).toBe(0);
    tap(button);
    await waitFor(() => expect(sent).toEqual([session('Hunter')]));
  });

  it('counts from when it could be pressed, not from when it was drawn', async () => {
    serveSheet(() => sheet());
    const sent = serveSessions();
    const fee = gate();
    server.use(
      http.get(assignmentsUrl, async () => {
        await fee.opened;
        return ok([{ id: 7, horseId: 1, isActive: true, trainerSessionRate: 400 }]);
      })
    );
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    await screen.findByRole('button', { name: 'Train Elegant Beauty in Hunter' });
    pass(3000);
    fee.open();
    const button = await live();
    pass(280);
    tap(button);
    expect(client.isMutating()).toBe(0);
    pass(230);
    tap(button);
    await waitFor(() => expect(sent).toEqual([session('Hunter')]));
  });

  it('takes no second tap of a Try Again that lay over it', async () => {
    serveSheet(() => sheet());
    const sent = serveSessions();
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    await live();
    pass(3000);
    server.use(http.get(sheetUrl, failed));
    await act(() => client.invalidateQueries({ queryKey: ['training', 'grounds'] }));
    const again = await screen.findByRole('button', { name: 'Try Again' });
    pass(3000);
    serveSheet(() => sheet());
    serveSessions();
    tap(again);
    await waitFor(() => expect(again).not.toBeInTheDocument());
    const button = await live();
    pass(280);
    tap(button);
    expect(client.isMutating()).toBe(0);
    expect(sent).toEqual([]);
  });

  it('takes no second tap of a control elsewhere, whose going moved the rows', async () => {
    serveSheet(() => sheet());
    const sent = serveSessions();
    const { client } = renderWithClient(
      <>
        <button type="button">Skip tutorial</button>
        <TrainingSheet horseId={1} />
      </>
    );
    const button = await live();
    pass(3000);
    tap(screen.getByRole('button', { name: 'Skip tutorial' }));
    pass(280);
    tap(button);
    expect(client.isMutating()).toBe(0);
    pass(230);
    tap(button, 2);
    await waitFor(() => expect(sent).toEqual([session('Hunter')]));
  });

  it.each([
    ['Enter', '{Enter}'],
    ['the space bar', ' '],
  ])('counts at once for %s, which chose it by name', async (_key, typed) => {
    serveSheet(() => sheet());
    const sent = serveSessions();
    renderWithClient(<TrainingSheet horseId={1} />);
    (await live()).focus();
    await userEvent.keyboard(typed);
    await waitFor(() => expect(sent).toEqual([session('Hunter')]));
  });
});

describe('what is said takes no room above the Train buttons', () => {
  const expectAfterTheButtons = (alert: HTMLElement) => {
    const last = trainButtons().at(-1)!;
    expect(last.compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  };

  it('a refusal', async () => {
    serveSheet(() => sheet());
    serveSessions({ dearer: true });
    renderWithClient(<TrainingSheet horseId={1} />);
    await pressOnceSeen(() => trainIn('Saddleseat'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The price changed.');
    expectAfterTheButtons(alert);
  });

  it('a horse that could not be read again', async () => {
    serveSheet(() => sheet());
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    await trainIn('Saddleseat');
    server.use(http.get(sheetUrl, failed));
    await act(() => client.invalidateQueries({ queryKey: ['training', 'grounds'] }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We couldn’t read this horse again.');
    expectAfterTheButtons(alert);
  });

  it('a fee that could not be read', async () => {
    serveSheet(() => sheet());
    server.use(http.get(assignmentsUrl, failed));
    renderWithClient(<TrainingSheet horseId={1} />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We couldn’t read your trainer’s fee.');
    expectAfterTheButtons(alert);
  });
});

describe('figures from before a session', () => {
  it('are not called today’s when the read after it failed, until one lands', async () => {
    serveSheet(() => sheet());
    let done = false;
    server.use(
      http.get(sheetUrl, () => (done ? failed() : ok(sheet()))),
      http.post(trainUrl, () => {
        done = true;
        return HttpResponse.json({ success: true, message: 'server words', updatedScore: 15 });
      })
    );
    renderWithClient(<TrainingSheet horseId={1} />);
    await pressOnceSeen(() => trainIn('Saddleseat'));
    expect(await screen.findByRole('alert')).toHaveTextContent('couldn’t read this horse');
    expect(screen.getByText('Ready in 7 days')).toBeInTheDocument();
    expect(screen.queryByText('Standing now')).not.toBeInTheDocument();
    expect(screen.queryByText('147')).not.toBeInTheDocument();

    serveSheet(() =>
      sheet({
        group: 'trained',
        reasonKind: 'trained',
        nextEligibleAt: '2031-03-09T20:00:00.000Z',
        shows: [show({ standing: 153, standingAfter: null, standingAfterHighest: null })],
      })
    );
    await userEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByText('Standing now')).toBeInTheDocument();
    expect(screen.getByText('153')).toBeInTheDocument();
  });
});

const horse = (id: number): TrainingListHorse => ({
  id,
  name: id === 1 ? 'Elegant Beauty' : `Horse ${id}`,
  breed: 'Arabian',
  ageYears: 3,
  imageUrl: null,
  reason: null,
  reasonKind: null,
  nextEligibleAt: null,
  entered: [],
});

/** Two horses a page; page 2 and later wait for `ready`. Records the pages asked for. */
function servePages(totalPages: number, ready: Promise<void> = Promise.resolve()) {
  const asked: number[] = [];
  server.use(
    http.get(`${base}/api/v1/training-grounds`, async ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get('page') ?? 1);
      asked.push(page);
      if (page > 1) await ready;
      return ok({
        counts: { ready: totalPages * 2, trained: 0, noTrainer: 0, ineligible: 0 },
        total: totalPages * 2,
        page,
        totalPages,
        horses: [horse(page * 2 - 1), horse(page * 2)],
      });
    })
  );
  return asked;
}

describe('where keyboard focus stays', () => {
  it('on its Train button while the horse is read again', async () => {
    serveSheet(() => sheet());
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    const button = await trainIn('Hunter');
    button.focus();
    const read = gate();
    server.use(
      http.get(sheetUrl, async () => {
        await read.opened;
        return ok(sheet());
      })
    );
    act(() => void client.invalidateQueries({ queryKey: ['training', 'grounds'] }));
    await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'true'));
    // jsdom leaves focus on a disabled button and browsers do not, so the attribute is judged.
    for (const each of trainButtons()) expect(each).not.toBeDisabled();
    expect(button).toHaveFocus();
    read.open();
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
    expect(button).toHaveFocus();
  });

  /** The page's part of it: a pick asks for the name to be focused. */
  function ListAndSheet() {
    const [picked, setPicked] = useState<number | null>(null);
    const [focusName, setFocusName] = useState(false);
    return (
      <>
        <HorseFinder
          group="ready"
          onGroupChange={() => {}}
          selectedId={picked}
          onPick={({ id }) => {
            setPicked(id);
            setFocusName(true);
          }}
        />
        {picked && (
          <TrainingSheet
            horseId={picked}
            focusName={focusName}
            onNameFocused={() => setFocusName(false)}
          />
        )}
      </>
    );
  }

  it.each([
    ['in the search box, when the player went there before the picked horse was read', true],
    ['on the name of the picked horse, when the player stayed', false],
  ])('%s', async (_words, goesToSearch) => {
    servePages(1);
    serveSheet(() => sheet());
    const read = gate();
    server.use(
      http.get(sheetUrl, async () => {
        await read.opened;
        return ok(sheet());
      })
    );
    renderWithClient(<ListAndSheet />);
    await userEvent.click(await screen.findByRole('button', { name: /Elegant Beauty/ }));
    const search = screen.getByRole('searchbox', { name: 'Find a horse by name' });
    if (goesToSearch) await userEvent.type(search, 'Ele');
    read.open();
    await trainIn('Saddleseat');
    if (goesToSearch) expect(search).toHaveFocus();
    else await waitFor(() => expect(nameHeading()).toHaveFocus());
  });

  it('on "Show more horses", then on the first new horse once there are no more', async () => {
    const page = gate();
    const asked = servePages(3, page.opened);
    renderWithClient(<ListAndSheet />);
    const more = await screen.findByRole('button', { name: 'Show more horses' });
    more.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(more).toHaveAttribute('aria-disabled', 'true'));
    expect(more).not.toBeDisabled();
    expect(more).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    page.open();
    await screen.findByRole('button', { name: /Horse 3/ });
    await waitFor(() => expect(more).not.toHaveAttribute('aria-disabled'));
    expect(more).toHaveFocus();
    expect(asked).toEqual([1, 2]);

    await userEvent.keyboard('{Enter}');
    const firstNew = await screen.findByRole('button', { name: /Horse 5/ });
    expect(more).not.toBeInTheDocument();
    expect(firstNew).toHaveFocus();
  });

  it('with nothing opened by an Enter still held down', async () => {
    servePages(2);
    renderWithClient(<ListAndSheet />);
    const held = { key: 'Enter', repeat: true };
    const more = await screen.findByRole('button', { name: 'Show more horses' });
    // fireEvent answers false when the page has refused the key.
    expect(fireEvent.keyDown(more, { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(more, held)).toBe(false);
    const horse = within(screen.getByRole('list', { name: 'Horses' })).getAllByRole('button')[0];
    expect(fireEvent.keyDown(horse, { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(horse, held)).toBe(false);
  });

  it('where the player went while the last horses were read', async () => {
    const page = gate();
    servePages(2, page.opened);
    renderWithClient(<ListAndSheet />);
    await userEvent.click(await screen.findByRole('button', { name: 'Show more horses' }));
    const search = screen.getByRole('searchbox', { name: 'Find a horse by name' });
    await userEvent.click(search);
    page.open();
    const horses = await screen.findByRole('list', { name: 'Horses' });
    await waitFor(() => expect(within(horses).getAllByRole('button')).toHaveLength(4));
    expect(search).toHaveFocus();
  });
});

it('keeps the hour of a run day with its number', () => {
  const now = new Date('2031-03-01T17:00:00Z');
  expect(runDayWords('2031-03-04', now)).toBe('Next · Tue 3\u00a0am\u00a0ET');
});
