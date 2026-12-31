/**
 * One horse's training sheet (Equoria-dcpyc.11, piece T2; Stacey's Q-DESK-1215 A).
 * Real parts, hooks and apiClient; only HTTP is answered.
 */

import { useState } from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { delay, http, HttpResponse } from 'msw';
import { server } from '../../../../test/msw/server';
import { TrainingSheet } from '../TrainingSheet';
import { base, clockAt, ok, renderWithClient, serveSheet, sheet, show } from './fixtures';

afterEach(() => {
  vi.useRealTimers();
});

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

  it.each([5, 6])(
    'says what a gain of %i makes, from the server, and names no trait',
    async (gain) => {
      const standingAfter = 40 + gain;
      serveSheet(() =>
        sheet({
          gain,
          shows: [show({ standing: 40, standingAfter, standingAfterHighest: standingAfter })],
        })
      );
      renderWithClient(<TrainingSheet horseId={1} />);
      await saddleseat();
      expect(screen.getByText(`40 → ${standingAfter}`)).toBeInTheDocument();
      expect(screen.queryByText(/trait/i)).not.toBeInTheDocument();
    }
  );

  it('says who a horse is without a breed, and never a level of the horse', async () => {
    serveSheet(() => {
      const plain = sheet({ horse: { ...sheet().horse, breed: null } });
      return { ...plain, horse: { ...plain.horse, level: 7 } };
    });
    renderWithClient(<TrainingSheet horseId={1} />);
    await saddleseat();
    expect(screen.getByText('15 years')).toBeInTheDocument();
    expect(screen.queryByText(/Level 7/)).not.toBeInTheDocument();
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
    ['trained', 'trained', null, 'Ready Sun · 4 pm ET'],
    ['ineligible', 'underAge', 'Under 3', 'Under 3'],
    ['ineligible', 'retired', 'Retired', 'Retired'],
  ] as const)('a %s horse (%s) has no Train button', async (group, reasonKind, reason, words) => {
    clockAt('2031-03-05T17:00:00Z');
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

  it('offers Train again when the week of the open horse ends', async () => {
    const due = Date.now() + 100;
    serveSheet(() =>
      Date.now() < due
        ? sheet({
            group: 'trained',
            reasonKind: 'trained',
            gain: null,
            nextEligibleAt: new Date(due).toISOString(),
          })
        : sheet()
    );
    renderWithClient(<TrainingSheet horseId={1} />);
    expect(await screen.findByText(/^Ready (Sun|Mon|Tue|Wed|Thu|Fri|Sat) · /)).toBeInTheDocument();
    expect(trainButtons()).toHaveLength(0);
    await waitFor(() => expect(trainButtons()).toHaveLength(23), { timeout: 4000 });
  });

  it('asks again when the server’s week has a little longer to go than the player’s', async () => {
    const due = Date.now() + 100;
    let readsAfter = 0;
    serveSheet(() => {
      if (Date.now() >= due) readsAfter += 1;
      return readsAfter > 1
        ? sheet()
        : sheet({
            group: 'trained',
            reasonKind: 'trained',
            gain: null,
            nextEligibleAt: new Date(due).toISOString(),
          });
    });
    renderWithClient(<TrainingSheet horseId={1} />);
    await waitFor(() => expect(readsAfter).toBe(1), { timeout: 4000 });
    expect(trainButtons()).toHaveLength(0);
    await waitFor(() => expect(trainButtons()).toHaveLength(23), { timeout: 4000 });
    expect(readsAfter).toBe(2);
  }, 10_000);

  it('counts the days down after a session, and offers Train again on the horse left open', async () => {
    clockAt('2031-02-25T20:00:00Z');
    const due = '2031-03-04T20:00:00.000Z';
    let done = false;
    serveSheet(() =>
      done && Date.now() < Date.parse(due) ? { ...trained(), nextEligibleAt: due } : sheet()
    );
    serveTraining(() => {
      done = true;
    });
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    await userEvent.click(await saddleseat());
    expect(await screen.findByText('Ready in 7 days')).toBeInTheDocument();

    /** The player comes back to the window: the horse is read again. */
    const comeBackAt = async (instant: string) => {
      vi.setSystemTime(new Date(instant));
      await act(() => client.refetchQueries({ queryKey: ['training'] }));
    };
    await comeBackAt('2031-02-27T21:00:00Z');
    expect(await screen.findByText('Ready in 5 days')).toBeInTheDocument();
    await comeBackAt('2031-03-04T14:00:00Z');
    expect(await screen.findByText('Ready Tue · 3 pm ET')).toBeInTheDocument();
    expect(trainButtons()).toHaveLength(0);
    await comeBackAt('2031-03-04T20:00:05Z');
    expect(await screen.findByText('One session every 7 days')).toBeInTheDocument();
    expect(trainButtons()).toHaveLength(23);
  });

  it('counts a day down while nothing is read', async () => {
    let due = '';
    serveSheet(() => (due ? { ...trained(), nextEligibleAt: due } : sheet()));
    serveTraining(() => {
      due = new Date(Date.now() + 6 * 86_400_000 + 500).toISOString();
    });
    renderWithClient(<TrainingSheet horseId={1} />);
    await userEvent.click(await saddleseat());
    expect(await screen.findByText('Ready in 6 days', {}, { timeout: 4000 })).toBeInTheDocument();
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

const nameHeading = () => screen.findByRole('heading', { level: 2, name: 'Elegant Beauty' });

/** Refuses the press because the fee is now 500, and answers the fee reads with it. */
function servePriceChange() {
  serveSheet(() => sheet());
  let fee = 400;
  const sent: unknown[] = [];
  server.use(
    http.get(`${base}/api/v1/trainers/assignments`, () =>
      ok([{ id: 7, horseId: 1, isActive: true, trainerSessionRate: fee }])
    ),
    http.post(`${base}/api/v1/training/train`, async ({ request }) => {
      sent.push(await request.json());
      fee = 500;
      return HttpResponse.json(
        { success: false, data: { code: 'priceChanged', currentPrice: 500 } },
        { status: 409 }
      );
    })
  );
  return sent;
}

/** The page's part of it: which horse's sheet is open. Horse 2 has the same trainer's fee. */
function TwoHorses() {
  const [id, setId] = useState(1);
  return (
    <>
      <button type="button" onClick={() => setId(1)}>
        Open horse 1
      </button>
      <button type="button" onClick={() => setId(2)}>
        Open horse 2
      </button>
      <TrainingSheet horseId={id} />
    </>
  );
}

function serveSecondHorse() {
  server.use(
    http.get(`${base}/api/v1/training-grounds/2`, () =>
      ok(sheet({ horse: { ...sheet().horse, id: 2, name: 'Bold Heritage' } }))
    ),
    http.get(`${base}/api/v1/trainers/assignments`, () =>
      ok(
        [1, 2].map((horseId) => ({ id: horseId, horseId, isActive: true, trainerSessionRate: 400 }))
      )
    )
  );
}

const open = (number: 1 | 2) =>
  userEvent.click(screen.getByRole('button', { name: `Open horse ${number}` }));

describe('keyboard focus on the training sheet', () => {
  it('moves to the horse’s name when a press is made, and stays there', async () => {
    let done = false;
    serveSheet(() => (done ? trained() : sheet()));
    serveTraining(() => {
      done = true;
    }, 50);
    renderWithClient(<TrainingSheet horseId={1} />);
    (await saddleseat()).focus();
    await userEvent.keyboard('{Enter}');
    const name = await nameHeading();
    expect(name).toHaveFocus();
    expect(await screen.findByText('Ready in 7 days')).toBeInTheDocument();
    expect(name).toHaveFocus();
  });

  it('keeps a still-held Enter off the new price after a refusal', async () => {
    const sent = servePriceChange();
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    (await saddleseat()).focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('alert');
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Train Elegant Beauty in Saddleseat for 500 EQ' })
      ).toBeEnabled()
    );
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(client.isMutating()).toBe(0));
    expect(sent).toHaveLength(1);
    expect(await nameHeading()).toHaveFocus();
  });

  it('moves to the name of a picked horse once it is read, each time it is asked', async () => {
    serveSheet(() => sheet());
    const onNameFocused = vi.fn();
    function Picked() {
      const [asked, setAsked] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setAsked(true)}>
            Pick again
          </button>
          <TrainingSheet
            horseId={1}
            focusName={asked}
            onNameFocused={() => {
              onNameFocused();
              setAsked(false);
            }}
          />
        </>
      );
    }
    renderWithClient(<Picked />);
    const name = await nameHeading();
    await waitFor(() => expect(name).toHaveFocus());
    expect(onNameFocused).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Pick again' }));
    expect(name).toHaveFocus();
    expect(onNameFocused).toHaveBeenCalledTimes(2);
  });

  it('takes no focus when no horse was picked', async () => {
    serveSheet(() => sheet());
    renderWithClient(<TrainingSheet horseId={1} />);
    await saddleseat();
    expect(document.body).toHaveFocus();
  });
});

describe('no live buttons on figures that may be out of date', () => {
  it.each([
    ['until the re-read lands', false],
    ['for as long as the re-read fails', true],
  ])('after leaving during a press, they wait %s', async (_words, fails) => {
    clockAt('2031-03-05T17:00:00Z');
    let done = false;
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    serveSheet(() => sheet());
    serveSecondHorse();
    server.use(
      http.get(`${base}/api/v1/training-grounds/1`, async () => {
        if (!done) return ok(sheet());
        if (fails) return HttpResponse.json({ success: false }, { status: 500 });
        await held;
        return ok(trained());
      })
    );
    serveTraining(() => {
      done = true;
    }, 50);
    const { client } = renderWithClient(<TwoHorses />);
    await userEvent.click(await saddleseat());
    await open(2);
    await waitFor(() => expect(client.isMutating()).toBe(0));
    await open(1);
    if (fails) expect(await screen.findByRole('alert')).toHaveTextContent('couldn’t read');
    expect(trainButtons()).toHaveLength(23);
    for (const button of trainButtons()) expect(button).toBeDisabled();
    release();
    if (!fails) {
      expect(await screen.findByText('Ready Sun · 4 pm ET')).toBeInTheDocument();
      expect(trainButtons()).toHaveLength(0);
    }
  });

  it('reads the sheet again after a press with no clear answer', async () => {
    clockAt('2031-03-05T17:00:00Z');
    let done = false;
    serveSheet(() => (done ? trained() : sheet()));
    server.use(
      http.post(`${base}/api/v1/training/train`, () => {
        done = true;
        return HttpResponse.json({ success: false }, { status: 500 });
      })
    );
    renderWithClient(<TrainingSheet horseId={1} />);
    await userEvent.click(await saddleseat());
    expect(await screen.findByText('Ready Sun · 4 pm ET')).toBeInTheDocument();
    expect(trainButtons()).toHaveLength(0);
  });

  it('keeps the buttons waiting when that read fails too', async () => {
    let done = false;
    serveSheet(() => sheet());
    server.use(
      http.get(`${base}/api/v1/training-grounds/1`, () =>
        done ? HttpResponse.json({ success: false }, { status: 500 }) : ok(sheet())
      ),
      http.post(`${base}/api/v1/training/train`, () => {
        done = true;
        return HttpResponse.json({ success: false }, { status: 500 });
      })
    );
    renderWithClient(<TrainingSheet horseId={1} />);
    await userEvent.click(await saddleseat());
    expect(await screen.findByText(/We couldn’t read this horse again\./)).toBeInTheDocument();
    expect(trainButtons()).toHaveLength(23);
    for (const button of trainButtons()) expect(button).toBeDisabled();
  });
});

describe('more of the training sheet', () => {
  it('sends one session for two presses drawn before the buttons wait', async () => {
    serveSheet(() => sheet());
    const sent = serveTraining(() => {}, 20);
    const onTrained = vi.fn();
    renderWithClient(<TrainingSheet horseId={1} onTrained={onTrained} />);
    const button = await saddleseat();
    // Inside one act nothing is drawn between them: the second finds the button enabled.
    await act(async () => {
      button.click();
      button.click();
    });
    await waitFor(() => expect(onTrained).toHaveBeenCalled());
    expect(sent).toHaveLength(1);
  });

  it('says where a horse stands now, with no arrow, when it cannot train', async () => {
    serveSheet(() => trained());
    renderWithClient(<TrainingSheet horseId={1} />);
    const shows = await screen.findByRole('region', { name: 'Upcoming shows' });
    expect(within(shows).getByText('Standing now')).toBeInTheDocument();
    expect(within(shows).getByText('153')).toBeInTheDocument();
    expect(within(shows).getByText('Level 4')).toBeInTheDocument();
    expect(shows).not.toHaveTextContent('→');
  });

  it('is still busy after leaving and coming back', async () => {
    serveSheet(() => sheet());
    serveSecondHorse();
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(`${base}/api/v1/training/train`, async () => {
        await held;
        return HttpResponse.json({ success: false }, { status: 400 });
      })
    );
    const { client } = renderWithClient(<TwoHorses />);
    await userEvent.click(await saddleseat());
    await open(2);
    await screen.findByRole('button', {
      name: 'Train Bold Heritage in Saddleseat for 400 EQ',
    });
    await open(1);
    const button = await saddleseat();
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    release();
    await waitFor(() => expect(client.isMutating()).toBe(0));
  });

  it('does not carry a refusal to the next horse', async () => {
    serveSheet(() => sheet());
    serveSecondHorse();
    server.use(
      http.post(`${base}/api/v1/training/train`, () =>
        HttpResponse.json({ success: false }, { status: 400 })
      )
    );
    renderWithClient(<TwoHorses />);
    await userEvent.click(await saddleseat());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await open(2);
    await screen.findByRole('heading', { level: 2, name: 'Bold Heritage' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('puts the new price on the buttons after a price change', async () => {
    servePriceChange();
    renderWithClient(<TrainingSheet horseId={1} />);
    await userEvent.click(await saddleseat());
    const dearer = await screen.findByRole('button', {
      name: 'Train Elegant Beauty in Saddleseat for 500 EQ',
    });
    expect(dearer).toHaveTextContent('500 EQ');
  });

  it('waits, with a way to try again, when the fee cannot be read', async () => {
    serveSheet(() => sheet());
    server.use(
      http.get(`${base}/api/v1/trainers/assignments`, () =>
        HttpResponse.json({ success: false }, { status: 500 })
      )
    );
    renderWithClient(<TrainingSheet horseId={1} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We couldn’t read your trainer’s fee.'
    );
    expect(trainButtons()).toHaveLength(23);
    for (const button of trainButtons()) expect(button).toBeDisabled();
    serveSheet(() => sheet());
    await userEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    await waitFor(async () => expect(await saddleseat()).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
