/**
 * One horse's training sheet (Equoria-dcpyc.11, piece T2; Stacey's Q-DESK-1215 A).
 * Real parts, hooks and apiClient; only HTTP is answered.
 */

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import { delay, http, HttpResponse } from 'msw';
import { server } from '../../../../test/msw/server';
import { TrainingSheet } from '../TrainingSheet';
import { base, ok, renderWithClient, serveSheet, sheet, show } from './fixtures';

const trainButtons = () => screen.queryAllByRole('button', { name: /^Train Elegant Beauty in / });
const saddleseat = () =>
  screen.findByRole('button', { name: 'Train Elegant Beauty in Saddleseat for 400 EQ' });

/** The train call: records what was sent and answers after `wait` ms. */
function serveTraining(onTrain: () => void = () => {}, wait = 0) {
  const sent: unknown[] = [];
  server.use(
    http.post(`${base}/api/v1/training/train`, async ({ request }) => {
      sent.push(await request.json());
      await delay(wait);
      onTrain();
      return HttpResponse.json({
        success: true,
        message: 'server words',
        updatedScore: 15,
        nextEligibleDate: '2031-03-09T20:00:00.000Z',
      });
    })
  );
  return sent;
}

const trained = () =>
  sheet({
    group: 'trained',
    reasonKind: 'trained',
    nextEligibleAt: '2031-03-09T20:00:00.000Z',
    gain: null,
    shows: [
      show({
        standing: 153,
        level: 4,
        standingAfter: null,
        levelAfter: null,
        standingAfterHighest: null,
        levelAfterHighest: null,
      }),
    ],
    disciplines: sheet().disciplines.map((d) =>
      d.name === 'Saddleseat' ? { ...d, standing: 153, level: 4 } : d
    ),
  });

describe('the training sheet', () => {
  it('draws 2 + 21 Train buttons with the fee, and none for Gaited', async () => {
    serveSheet(() => sheet());
    renderWithClient(<TrainingSheet horseId={1} />);
    await saddleseat();
    expect(trainButtons()).toHaveLength(23);
    for (const button of trainButtons()) expect(button).toHaveTextContent('400 EQ');
    expect(screen.queryByText('Gaited')).not.toBeInTheDocument();
    const shows = screen.getByRole('region', { name: 'Upcoming shows' });
    expect(within(shows).getAllByRole('button')).toHaveLength(2);
    const others = screen.getByRole('region', { name: 'Other disciplines' });
    expect(within(others).getAllByRole('button')).toHaveLength(21);
    expect(within(others).queryByText('Saddleseat')).not.toBeInTheDocument();
  });

  it('says who the horse is, what a show needs and what training makes of it', async () => {
    serveSheet(() => sheet());
    renderWithClient(<TrainingSheet horseId={1} />);
    await saddleseat();
    expect(screen.getByRole('link', { name: 'Elegant Beauty' })).toHaveAttribute(
      'href',
      '/horses/1'
    );
    expect(screen.getByText('American Saddlebred · 15 years')).toBeInTheDocument();
    expect(screen.getByText('Trainer · Owen Hale')).toBeInTheDocument();
    expect(screen.getByText('One session every 7 days')).toBeInTheDocument();
    expect(screen.getByText('Fed · Shoeing due · No tack')).toBeInTheDocument();
    const shows = screen.getByRole('region', { name: 'Upcoming shows' });
    expect(within(shows).getByText('3 shows · Level 3 (100–149)')).toBeInTheDocument();
    expect(within(shows).getByText('Next · Tue, Mar 4, 3 am ET')).toBeInTheDocument();
    expect(within(shows).getByText('147 → 152')).toBeInTheDocument();
    expect(within(shows).getByText('Level 3 → Level 4')).toBeInTheDocument();
    expect(within(shows).getAllByText('Entries stay in Level 3')).toHaveLength(1);
  });

  it('draws a range where the gain can differ, and says open and lower-bound levels', async () => {
    serveSheet(() =>
      sheet({
        shows: [
          show({
            levelMin: null,
            levelMax: null,
            count: 1,
            standing: 144,
            standingAfter: 149,
            levelAfter: 3,
            standingAfterHighest: 150,
            levelAfterHighest: 4,
            staysInLevel: false,
          }),
          show({ discipline: 'Fine Harness', levelMin: 2, levelMax: null, staysInLevel: false }),
        ],
      })
    );
    renderWithClient(<TrainingSheet horseId={1} />);
    await saddleseat();
    expect(screen.getByText('144 → 149–150')).toBeInTheDocument();
    expect(screen.getByText('Level 3 → Level 3–4')).toBeInTheDocument();
    expect(screen.getByText('1 show · All levels')).toBeInTheDocument();
    expect(screen.getByText('3 shows · Level 2 and up (50+)')).toBeInTheDocument();
  });

  it('keeps every button, disabled with its fee, when the money is short', async () => {
    serveSheet(() => sheet(), { money: 399 });
    renderWithClient(<TrainingSheet horseId={1} />);
    expect(await screen.findByText('Insufficient funds')).toBeInTheDocument();
    expect(trainButtons()).toHaveLength(23);
    for (const button of trainButtons()) {
      expect(button).toBeDisabled();
      expect(button).toHaveTextContent('400 EQ');
    }
  });

  it('sends one session however fast it is pressed, then writes the re-read figures', async () => {
    let done = false;
    serveSheet(() => (done ? trained() : sheet()));
    const sent = serveTraining(() => {
      done = true;
    }, 50);
    const onTrained = vi.fn();
    renderWithClient(<TrainingSheet horseId={1} onTrained={onTrained} />);
    const button = await saddleseat();
    await userEvent.dblClick(button);
    // Every button of this horse waits while the session is on its way.
    for (const other of trainButtons()) expect(other).toBeDisabled();
    await waitFor(() => expect(onTrained).toHaveBeenCalledTimes(1));
    expect(sent).toEqual([{ horseId: 1, discipline: 'Saddleseat', price: 400 }]);
    // 153 is what the server says now, not the 152 promised before the press.
    expect(onTrained).toHaveBeenCalledWith({
      horseId: 1,
      line: 'Elegant Beauty · Saddleseat · 147 → 153',
    });
    expect(await screen.findByText('Ready in 7 days')).toBeInTheDocument();
    expect(trainButtons()).toHaveLength(0);
  });

  it('offers no second session when the read after the press fails', async () => {
    let done = false;
    serveSheet(() => sheet());
    server.use(
      http.get(`${base}/api/v1/training-grounds/1`, () =>
        done ? HttpResponse.json({ success: false }, { status: 500 }) : ok(sheet())
      )
    );
    serveTraining(() => {
      done = true;
    });
    const onTrained = vi.fn();
    renderWithClient(<TrainingSheet horseId={1} onTrained={onTrained} />);
    await userEvent.click(await saddleseat());
    await waitFor(() =>
      expect(onTrained).toHaveBeenCalledWith({ horseId: 1, line: 'Elegant Beauty · Saddleseat' })
    );
    expect(trainButtons()).toHaveLength(0);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We couldn’t read this horse again.'
    );
  });

  it('says a refusal in place', async () => {
    serveSheet(() => sheet());
    server.use(
      http.post(`${base}/api/v1/training/train`, () =>
        HttpResponse.json(
          { success: false, data: { code: 'priceChanged', currentPrice: 500 } },
          { status: 409 }
        )
      )
    );
    renderWithClient(<TrainingSheet horseId={1} />);
    await userEvent.click(await saddleseat());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The price changed. The button shows the new price.'
    );
  });

  it.each([
    ['trained', 'trained', null, 'Ready Sun · 4 pm'],
    ['ineligible', 'underAge', 'Under 3', 'Under 3'],
    ['ineligible', 'retired', 'Retired', 'Retired'],
  ] as const)('a %s horse (%s) has no Train button', async (group, reasonKind, reason, words) => {
    serveSheet(() =>
      sheet({
        group,
        reasonKind,
        reason,
        gain: null,
        nextEligibleAt: group === 'trained' ? '2031-03-09T20:00:00.000Z' : null,
      })
    );
    renderWithClient(<TrainingSheet horseId={1} />);
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: /^Train/ })).toHaveLength(0);
    expect(screen.getByRole('region', { name: 'Other disciplines' })).toBeInTheDocument();
  });

  it('gives the way to a trainer', async () => {
    serveSheet(() =>
      sheet({ group: 'noTrainer', reasonKind: 'noTrainer', reason: 'Needs one.', trainer: null })
    );
    renderWithClient(<TrainingSheet horseId={1} />);
    expect(await screen.findByRole('link', { name: 'Assign Trainer' })).toHaveAttribute(
      'href',
      '/trainers?horseId=1'
    );
    expect(screen.getByText('No trainer assigned')).toBeInTheDocument();
  });

  it('says bad health in health words, with the way to the Vet', async () => {
    serveSheet(() =>
      sheet({
        group: 'ineligible',
        reasonKind: 'badHealth',
        reason: 'Elegant Beauty is in Bad health and cannot train.',
      })
    );
    renderWithClient(<TrainingSheet horseId={1} />);
    expect(await screen.findByRole('link', { name: 'See the Vet' })).toHaveAttribute(
      'href',
      '/vet?horseId=1'
    );
    expect(
      screen.getByText('Elegant Beauty is in Bad health and cannot train.')
    ).toBeInTheDocument();
  });

  it('keeps an error with a way to try again', async () => {
    server.use(
      http.get(`${base}/api/v1/training-grounds/1`, () =>
        HttpResponse.json({ success: false }, { status: 500 })
      )
    );
    renderWithClient(<TrainingSheet horseId={1} />);
    expect(await screen.findByRole('button', { name: 'Try Again' })).toBeInTheDocument();
  });
});
