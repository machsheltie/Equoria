/**
 * The Training Grounds: what a session leaves on the page, for its horse and for the others.
 *
 * These checks came from the old Training Center's tests (Equoria-dcpyc.12; Q-DESK-1215 A took
 * its popup away): the horse moves on the page and nothing pops up (q173), one press sends one
 * session and another horse is free meanwhile (Equoria-4ixyu.8), a server that is down leaves
 * its message on screen (Equoria-sqgjl), and the server alone says who is ready
 * (Equoria-du9bn).
 */

import { Fragment, StrictMode } from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { delay, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clockAt } from '@/components/training/grounds/__tests__/fixtures';
import { actionMessageFor, trainRefused, trainRefusalCodes } from '@/lib/http/actionMessage';
import {
  groupButton,
  newClient,
  open,
  row,
  serveStable,
  sheetName,
  sheets,
  trainButtons,
  trainIn,
} from './trainingGroundsPage';

const refused = () =>
  HttpResponse.json({ success: false, message: 'server words' }, { status: 400 });
const session = (horseId: number) => ({ horseId, discipline: 'Barrel Racing', price: 400 });
const pressTrain = async (name: string) => {
  await waitFor(async () => expect(await trainIn(name)).toBeEnabled());
  await userEvent.click(await trainIn(name));
};
/** Lets a request that should not have been made reach the server. */
const settle = () => act(() => delay(50));

// The stable's trained horses are ready a week from this very time: its words carry the date.
beforeEach(() => {
  clockAt('2031-02-25T20:00:00Z');
});
afterEach(() => {
  vi.useRealTimers();
});

describe('after a session', () => {
  it('the horse is counted and listed as trained, with its next date, and nothing pops up', async () => {
    serveStable();
    open();
    await pressTrain('Elegant Beauty');

    expect(await screen.findByRole('button', { name: 'Trained 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ready 1' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/training (complete|results)/i)).not.toBeInTheDocument();
    const ready = within(screen.getByRole('list', { name: 'Horses' }));
    expect(ready.queryByRole('button', { name: /Elegant Beauty/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Trained 1' }));
    expect(await row('Elegant Beauty')).toHaveTextContent('Ready Tue, Mar 4 · 3 pm ET');
  });

  it.each([
    ['', Fragment],
    [' in strict mode', StrictMode],
  ])('two presses in one tick have sent one session%s', async (_how, Wrapper) => {
    const stable = serveStable();
    stable.hold();
    open('/training', newClient(), Wrapper);
    await waitFor(async () => expect(await trainIn('Elegant Beauty')).toBeEnabled());
    const button = await trainIn('Elegant Beauty');
    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    await settle();
    expect(stable.sent).toEqual([session(1)]);
    expect(button).toBeDisabled();

    await stable.answer();
    expect(await screen.findByRole('button', { name: 'Trained 1' })).toBeInTheDocument();
    expect(stable.sent).toHaveLength(1);
  });

  it('that was refused, the horse stays open and the next press goes', async () => {
    const stable = serveStable();
    stable.refuseNext(refused);
    const { client } = open();
    await pressTrain('Elegant Beauty');
    expect(await screen.findByRole('alert')).toHaveTextContent(trainRefused[400] as string);
    expect(await sheetName('Elegant Beauty')).toBeInTheDocument();
    await waitFor(() => expect(client.isFetching()).toBe(0));

    await pressTrain('Elegant Beauty');
    await waitFor(() => expect(stable.sent).toEqual([session(1), session(1)]));
  });
});

describe('while a horse is being trained', () => {
  it('another can be, and both end up trained', async () => {
    const stable = serveStable();
    stable.hold();
    open();
    await pressTrain('Elegant Beauty');
    await userEvent.click(await row('Bold Heritage'));
    await pressTrain('Bold Heritage');
    await waitFor(() => expect(stable.sent).toEqual([session(1), session(2)]));

    await stable.answer(2);
    expect(await screen.findByRole('button', { name: 'Trained 1' })).toBeInTheDocument();
    await stable.answer(1);
    expect(await screen.findByRole('button', { name: 'Trained 2' })).toBeInTheDocument();
  });

  it.each([
    ['answer', false],
    ['refusal', true],
  ])('its %s leaves the horse opened since as it is', async (_what, isRefused) => {
    const stable = serveStable();
    stable.hold();
    const { client } = open();
    await pressTrain('Elegant Beauty');
    await waitFor(() => expect(stable.sent).toHaveLength(1));
    await userEvent.click(await row('Bold Heritage'));
    await waitFor(async () => expect(await trainIn('Bold Heritage')).toBeEnabled());

    if (isRefused) stable.refuseNext(refused);
    await stable.answer(1);
    await waitFor(() => expect(client.isMutating()).toBe(0));
    await settle();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(await sheetName('Bold Heritage')).toBeInTheDocument();
    expect(sheets()).toHaveLength(1);
    expect(await trainIn('Bold Heritage')).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(stable.sent).toHaveLength(1);
  });
});

/**
 * The session counts, its answer is lost and nothing can be read. Old contract: the popup kept
 * its message by not reading until it was closed. There is no popup to lose now, so the page
 * reads at once, keeps the message, and offers Try Again.
 */
describe('when the server goes down at the press', () => {
  const failures = [
    {
      what: 'a 503',
      statusCode: 503,
      reply: () => HttpResponse.json({ message: 'Unavailable', status: 'error' }, { status: 503 }),
    },
    { what: 'no answer', statusCode: 0, reply: () => HttpResponse.error() },
  ];

  async function pressAndLose(reply: () => Response) {
    const stable = serveStable();
    stable.goDownAtNext(reply);
    const view = open();
    await pressTrain('Elegant Beauty');
    await waitFor(() => expect(view.client.isMutating()).toBe(0));
    await screen.findByText('We couldn’t read this horse again.');
    await waitFor(() => expect(view.client.isFetching()).toBe(0));
    return { stable, view };
  }

  it.each(failures)(
    '$what: its message stays, and Try Again shows the horse trained',
    async (f) => {
      const { stable } = await pressAndLose(f.reply);
      const message = actionMessageFor(
        { statusCode: f.statusCode },
        trainRefused,
        trainRefusalCodes
      );
      expect(screen.getByText(message)).toBeVisible();
      expect(await sheetName('Elegant Beauty')).toBeInTheDocument();
      for (const button of trainButtons()) expect(button).toBeDisabled();

      stable.back();
      const horse = within(screen.getByRole('article', { name: 'Selected horse' }));
      await userEvent.click(horse.getByRole('button', { name: 'Try Again' }));
      expect(await horse.findByText('Ready Tue, Mar 4 · 3 pm ET')).toBeInTheDocument();
      expect(trainButtons()).toHaveLength(0);
      expect(stable.sent).toHaveLength(1);
    }
  );

  it.each(failures)('$what: the next visit reads the horse as trained', async ({ reply }) => {
    const { stable, view } = await pressAndLose(reply);
    view.unmount();
    stable.back();
    open('/training', view.client);
    expect(await screen.findByRole('button', { name: 'Trained 1' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Trained 1' }));
    expect(await row('Elegant Beauty')).toHaveTextContent('Ready Tue, Mar 4 · 3 pm ET');
  });
});

describe('the server says who is ready', () => {
  it('a horse it refuses is under Ineligible with the reason, and has no Train button', async () => {
    serveStable({ 1: 'ready', 2: 'ineligible' });
    open();
    await trainIn('Elegant Beauty');
    await groupButton(/^Ready 1$/);
    expect(
      within(screen.getByRole('list', { name: 'Horses' })).getAllByRole('button')
    ).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: 'Ineligible 1' }));
    expect(await row('Bold Heritage')).toHaveTextContent('Retired');
    await userEvent.click(await row('Bold Heritage'));
    expect(await sheetName('Bold Heritage')).toBeInTheDocument();
    const horse = within(screen.getByRole('article', { name: 'Selected horse' }));
    expect(horse.getByText('Retired')).toBeInTheDocument();
    expect(trainButtons()).toHaveLength(0);
  });
});
