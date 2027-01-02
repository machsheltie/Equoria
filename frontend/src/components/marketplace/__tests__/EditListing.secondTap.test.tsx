/**
 * Edit listing's buttons rest under a finger when they appear (Equoria-pp9ea): the second of two
 * quick taps on Edit would press Take off sale or End stud listing. A key does not wait, and
 * the browser itself counts a mouse's second click as a double click, which is refused.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import { delay } from 'msw';
import { describe, expect, it } from 'vitest';
import { answerListings, listing, lookFirst, openEdit, setVisitDown } from './saleBooksHarness';

const offButtons = [
  ['Take off sale', 'DELETE /api/v1/marketplace/list/100002'],
  ['End stud listing', 'DELETE /api/v1/horses/100002/stud-listing'],
] as const;

type Sent = ReturnType<typeof answerListings>;
const requests = (sent: Sent) => sent.map(({ method, path }) => `${method} ${path}`);
/** Long enough for a request that was sent to have reached the server. */
const passes = () => act(() => delay(60));
const tap = (user: Awaited<ReturnType<typeof openEdit>>['user'], target: Element) =>
  user.pointer({ keys: '[TouchA]', target });

describe.each(offButtons)('%s', (name, request) => {
  it('is not taken by a tap as soon as Edit listing is there', async () => {
    const sent = answerListings([listing()]);
    const { user, edit } = await openEdit();
    const button = edit.getByRole('button', { name });
    await tap(user, button);
    await passes();
    expect(requests(sent)).toEqual([]);

    await lookFirst();
    await tap(user, button);
    await passes();
    expect(requests(sent)).toEqual([request]);
  });

  it('rests like a tap on a device that does not say what pointed', async () => {
    const sent = answerListings([listing()]);
    const { edit } = await openEdit();
    const button = edit.getByRole('button', { name });
    const pointer = { pointerId: 7, pointerType: '' };
    const press = () => {
      fireEvent.pointerDown(button, pointer);
      fireEvent.mouseDown(button);
      fireEvent.pointerUp(button, pointer);
      fireEvent.mouseUp(button);
      fireEvent(
        button,
        new PointerEvent('click', { bubbles: true, cancelable: true, detail: 1, ...pointer })
      );
    };
    press();
    await passes();
    expect(requests(sent)).toEqual([]);

    await lookFirst();
    press();
    await passes();
    expect(requests(sent)).toEqual([request]);
  });

  it('is pressed by Enter at once', async () => {
    const sent = answerListings([listing()]);
    const { user, edit } = await openEdit();
    act(() => edit.getByRole('button', { name }).focus());
    await user.keyboard('{Enter}');
    await passes();
    expect(requests(sent)).toEqual([request]);
  });

  it('rests again when it comes back after "Read the listing again"', async () => {
    let isFirst = true;
    const sent = answerListings([listing()], () => {
      if (!isFirst) return undefined;
      isFirst = false;
      // No answer, and nothing was changed.
      return { status: 0 };
    });
    setVisitDown(true);
    const { user, edit, write, save } = await openEdit();
    await write('Stud fee EQ', '500');
    await user.click(save);
    const again = await edit.findByRole('button', { name: 'Read the listing again' });
    // The buttons have long been gone: their first rest is over.
    await lookFirst();
    setVisitDown(false);
    await tap(user, again);
    const button = await screen.findByRole('button', { name });
    await tap(user, button);
    await passes();
    expect(sent).toHaveLength(1);

    await lookFirst();
    await tap(user, button);
    await passes();
    expect(requests(sent).slice(1)).toEqual([request]);
  });
});
