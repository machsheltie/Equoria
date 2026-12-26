/**
 * One trainer, many horses, on My Trainers (Equoria-sriba; owner ruling 2026-12-25,
 * chat-1225-trainers: "Trainers shouldnt only be able to train one horse").
 *
 * Real components, hooks and api-client; only the network is stubbed (MSW).
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from '../../test/utils';
import { server } from '@/test/msw/server';
import MyTrainersDashboard from '../trainer/MyTrainersDashboard';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const userId = 'user-sriba';

const trainer = (id: number, firstName: string, lastName: string) => ({
  id,
  firstName,
  lastName,
  name: `${firstName} ${lastName}`,
  starLevel: 'novice',
  personality: 'patient',
  sessionRate: 200,
  careerWeeks: 3,
  retired: false,
});

const assignment = (id: number, trainerId: number, trainerName: string, horse: Horse) => ({
  id,
  trainerId,
  trainerName,
  horseId: horse.id,
  horseName: horse.name,
  trainerPersonality: 'patient',
  trainerSessionRate: 200,
  startDate: '2026-12-01T12:00:00Z',
  isActive: true,
});

interface Horse {
  id: number;
  name: string;
}
const horse = (id: number, name: string) => ({
  id,
  name,
  breed: { id: 1, name: 'Thoroughbred' },
  age: 5,
});
const juniper = horse(1, 'Juniper');
const comet = horse(2, 'Comet');
const willow = horse(3, 'Willow');
const ember = horse(4, 'Ember');
const sable = horse(5, 'Sable');

const usualHeld = () => [
  assignment(101, 10, 'Bram Holt', juniper),
  assignment(102, 10, 'Bram Holt', comet),
  assignment(103, 10, 'Bram Holt', willow),
  assignment(104, 11, 'Ada Finch', ember),
];

/** `held` is read on every request, so a test can change it under the page. */
function show({
  viewedHorseId,
  held = usualHeld(),
}: { viewedHorseId?: number; held?: ReturnType<typeof usualHeld> } = {}) {
  server.use(
    http.get(`${base}/api/v1/trainers/user/${userId}`, () =>
      HttpResponse.json({
        success: true,
        data: [trainer(10, 'Bram', 'Holt'), trainer(11, 'Ada', 'Finch')],
      })
    ),
    http.get(`${base}/api/v1/trainers/assignments`, () =>
      HttpResponse.json({ success: true, data: [...held] })
    ),
    http.get(`${base}/api/v1/horses`, () =>
      HttpResponse.json({ success: true, data: [juniper, comet, willow, ember, sable] })
    )
  );
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <BrowserRouter>
        <MyTrainersDashboard userId={userId} viewedHorseId={viewedHorseId} />
      </BrowserRouter>
    </QueryClientProvider>
  );
  return userEvent.setup();
}

async function openPicker(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByTestId('assign-button-10'));
  const picker = await screen.findByTestId('horse-picker-modal');
  await within(picker).findByRole('button', { name: /Sable/ });
  return picker;
}

describe('MyTrainersDashboard: a trainer with many horses (Equoria-sriba)', () => {
  it('lists every horse, and unassigning one names it and ends only that one', async () => {
    const ended: string[] = [];
    const user = show();
    server.use(
      http.delete(`${base}/api/v1/trainers/assignments/:id`, ({ params }) => {
        ended.push(String(params.id));
        return HttpResponse.json({ success: true, data: null });
      })
    );

    const card = await screen.findByTestId('trainer-card-10');
    for (const name of ['Juniper', 'Comet', 'Willow']) {
      expect(within(card).getByText(name)).toBeInTheDocument();
    }
    expect(within(card).getByText('Assigned Horses')).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Unassign trainer from Comet' }));
    await user.click(await screen.findByRole('button', { name: 'Remove Trainer' }));
    await waitFor(() => expect(ended).toEqual(['102']));
  });

  it('with six horses the card lists them all and says how many in words', async () => {
    const six = [juniper, comet, willow, ember, sable, horse(6, 'Marigold')];
    show({ held: six.map((h, i) => assignment(101 + i, 10, 'Bram Holt', h)) });

    const card = await screen.findByTestId('trainer-card-10');
    for (const { name } of six) {
      expect(
        within(card).getByRole('button', { name: `Unassign trainer from ${name}` })
      ).toBeInTheDocument();
    }
    // The list scrolls, so the heading says how many there are.
    expect(within(card).getByRole('heading', { name: '6 Assigned Horses' })).toBeInTheDocument();
  });

  it('after a refused assignment the list is read again and agrees with the message', async () => {
    const held = [assignment(101, 10, 'Bram Holt', juniper)];
    const user = show({ held });
    server.use(
      http.post(`${base}/api/v1/trainers/assignments`, () => {
        // Given in another tab: the next read of the list says so.
        held.push(assignment(105, 10, 'Bram Holt', sable));
        return HttpResponse.json(
          { success: false, message: 'RAW-SERVER-TEXT', code: 'alreadyOnHorse' },
          { status: 400 }
        );
      })
    );

    const picker = await openPicker(user);
    await user.click(within(picker).getByRole('button', { name: /Sable/ }));

    expect(await within(picker).findByRole('alert')).toHaveTextContent(
      'They are already assigned to this horse.'
    );
    await waitFor(() =>
      expect(within(picker).getByRole('button', { name: /Sable/ })).toHaveTextContent(
        'Already with this trainer'
      )
    );
    expect(within(picker).getByRole('button', { name: /Sable/ })).toBeDisabled();
  });

  it('after a refused unassign the card drops the horse they no longer train', async () => {
    const held = [
      assignment(101, 10, 'Bram Holt', juniper),
      assignment(102, 10, 'Bram Holt', comet),
    ];
    const user = show({ held });
    server.use(
      http.delete(`${base}/api/v1/trainers/assignments/:id`, () => {
        held.pop(); // ended in another tab
        return HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 409 });
      })
    );

    const card = await screen.findByTestId('trainer-card-10');
    await user.click(within(card).getByRole('button', { name: 'Unassign trainer from Comet' }));
    await user.click(await screen.findByRole('button', { name: 'Remove Trainer' }));

    await waitFor(() => expect(within(card).queryByText('Comet')).not.toBeInTheDocument());
    expect(within(card).getByText('Juniper')).toBeInTheDocument();
  });

  it('the picker offers a free horse, says who trains a taken one, and closes off their own', async () => {
    const bodies: unknown[] = [];
    const user = show();
    server.use(
      http.post(`${base}/api/v1/trainers/assignments`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ success: true, data: {} }, { status: 201 });
      })
    );

    const picker = await openPicker(user);
    const juniperChoice = within(picker).getByRole('button', { name: /Juniper/ });
    expect(juniperChoice).toBeDisabled();
    expect(juniperChoice).toHaveTextContent('Already with this trainer');
    const emberChoice = within(picker).getByRole('button', { name: /Ember/ });
    expect(emberChoice).toBeEnabled();
    expect(emberChoice).toHaveTextContent('Now with Ada Finch, who will be replaced');
    const sableChoice = within(picker).getByRole('button', { name: /Sable/ });
    expect(sableChoice).not.toHaveTextContent(/with/i);

    await user.click(sableChoice);
    await waitFor(() => expect(bodies).toEqual([{ trainerId: 10, horseId: 5 }]));
    await waitFor(() => expect(screen.queryByTestId('horse-picker-modal')).toBeNull());
  });

  it('come from a horse, that horse is first in the picker and stays in the trainer link', async () => {
    const user = show({ viewedHorseId: sable.id });
    expect(await screen.findByTestId('trainer-link-10')).toHaveAttribute(
      'href',
      '/trainers/10?horseId=5'
    );
    const picker = await openPicker(user);
    const [first] = within(picker).getAllByRole('button');
    expect(first).toHaveTextContent('Sable');
  });

  it.each([
    [
      400,
      'alreadyOnHorse',
      'Could not assign the trainer. They are already assigned to this horse.',
    ],
    [400, 'staffRetired', /They have left your staff/],
    [400, undefined, /That pairing didn't go through/],
    [404, undefined, /no longer in your stable/],
  ])('a %s refusal coded %s says what is wrong', async (status, code, words) => {
    const user = show();
    server.use(
      http.post(`${base}/api/v1/trainers/assignments`, () =>
        HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT', code }, { status })
      )
    );
    const picker = await openPicker(user);
    await user.click(within(picker).getByRole('button', { name: /Sable/ }));

    const alert = await within(picker).findByRole('alert');
    expect(alert).toHaveTextContent(words);
    expect(alert).not.toHaveTextContent(/highlighted|RAW-SERVER-TEXT/i);
  });
});

describe('MyTrainersDashboard: a list that fails to load again (Equoria-hxt2t)', () => {
  it('a refusal followed by a failed read keeps the picker, the reason and the cards', async () => {
    const user = show();
    let refused = false;
    const busy = () =>
      HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 429 });
    server.use(
      http.post(`${base}/api/v1/trainers/assignments`, () => {
        refused = true;
        return HttpResponse.json(
          { success: false, message: 'RAW-SERVER-TEXT', code: 'horseRetired' },
          { status: 400 }
        );
      }),
      http.get(`${base}/api/v1/trainers/user/${userId}`, () => (refused ? busy() : undefined)),
      http.get(`${base}/api/v1/trainers/assignments`, () => (refused ? busy() : undefined))
    );
    const picker = await openPicker(user);
    await user.click(within(picker).getByRole('button', { name: /Sable/ }));

    const notice = await screen.findByText("The newest list of your trainers didn't load.");
    expect(within(picker).getByRole('alert')).toHaveTextContent(/Retired horses/);
    expect(screen.getByTestId('trainer-card-10')).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load your trainers")).not.toBeInTheDocument();

    await user.keyboard('{Escape}');
    refused = false;
    await user.click(await screen.findByRole('button', { name: 'Try Again' }));
    await waitFor(() => expect(notice).not.toBeInTheDocument());
    expect(document.body).not.toHaveFocus();
  });
});
