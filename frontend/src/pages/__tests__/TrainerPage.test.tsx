/**
 * TrainerPage — each trainer has its own page (Equoria-r8a6h, owner ruling q82
 * 2026-10-26). It shows the trainer's skill level, personality, speciality and
 * per-session fee, "Coming soon" for trainer fit, no XP, and the "Assign Trainer"
 * action: one-step hire and assign for a candidate on offer, plain assignment for
 * a trainer already hired. Real providers, router and hooks; only the network is stubbed.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import TrainerPage from '../TrainerPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const MARKETPLACE = `${base}/api/v1/trainers/marketplace`;
const HIRE = `${base}/api/v1/trainers/marketplace/hire`;
const ASSIGN = `${base}/api/v1/trainers/assignments`;
const HIRED = `${base}/api/v1/trainers/user/1`;
const HORSES = `${base}/api/v1/horses`;

const offer = {
  marketplaceId: 'mk-1',
  firstName: 'Ada',
  lastName: 'Vane',
  starLevel: 'expert',
  personality: 'focused',
  speciality: 'Dressage',
  sessionRate: 100,
  bio: 'Patient with nervous horses.',
  availability: true,
};

const hiredTrainer = {
  id: 10,
  firstName: 'Bram',
  lastName: 'Holt',
  name: 'Bram Holt',
  personality: 'encouraging',
  speciality: 'Show Jumping',
  sessionRate: 175,
  experience: 40,
  starLevel: 'novice',
  careerWeeks: 12,
  retired: false,
  bio: 'Builds confidence.',
};

const horses = [
  { id: 7, name: 'Thunder', breed: { id: 1, name: 'Thoroughbred' }, age: 5 },
  { id: 9, name: 'Comet', breed: { id: 1, name: 'Thoroughbred' }, age: 6 },
  // Too old to train, so no trainer's list offers her (Equoria-tvpa2).
  { id: 11, name: 'Old Bess', breed: { id: 1, name: 'Thoroughbred' }, age: 21 },
];

function stubReads() {
  server.use(
    http.get(MARKETPLACE, () =>
      HttpResponse.json({
        success: true,
        data: {
          trainers: [offer],
          lastRefresh: '2026-10-01T00:00:00Z',
          nextFreeRefresh: '2026-10-08T00:00:00Z',
          refreshCost: 50,
          canRefreshFree: false,
        },
      })
    ),
    http.get(HIRED, () => HttpResponse.json({ success: true, data: [hiredTrainer] })),
    http.get(HORSES, () => HttpResponse.json({ success: true, data: horses }))
  );
}

function renderAt(url: string) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/trainers/:trainerId" element={<TrainerPage />} />
            <Route path="/trainers/offers/:marketplaceId" element={<TrainerPage />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('TrainerPage — a trainer on offer (Equoria-r8a6h q82)', () => {
  it('shows the trainer, personality, speciality, fee and "Coming soon" for fit, with no XP', async () => {
    stubReads();
    renderAt('/trainers/offers/mk-1');

    expect(await screen.findByRole('heading', { level: 1, name: 'Ada Vane' })).toBeInTheDocument();
    const page = screen.getByTestId('trainer-page');
    expect(page).toHaveTextContent('Focused');
    expect(screen.getByTestId('trainer-speciality')).toHaveTextContent(/dressage/i);
    expect(screen.getByTestId('trainer-fee')).toHaveTextContent(/100/);
    expect(screen.getByTestId('trainer-fit')).toHaveTextContent('Coming soon');
    expect(page).not.toHaveTextContent(/\bxp\b|experience/i);
    expect(screen.getByTestId('assign-trainer-button')).toHaveTextContent('Assign Trainer');
  });

  it('Assign Trainer with a horse in view hires and assigns in one request, then confirms', async () => {
    stubReads();
    const bodies: unknown[] = [];
    server.use(
      http.post(HIRE, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(
          { success: true, data: { trainer: { id: 1 }, cost: 0, assignment: { horseId: 7 } } },
          { status: 201 }
        );
      })
    );
    const user = userEvent.setup();
    renderAt('/trainers/offers/mk-1?horseId=7');

    await user.click(await screen.findByTestId('assign-trainer-button'));
    const dialog = await screen.findByTestId('assign-trainer-dialog');
    await waitFor(() => expect(dialog).toHaveTextContent(/Thunder/));
    expect(within(dialog).queryByRole('combobox')).not.toBeInTheDocument();
    await user.click(within(dialog).getByTestId('confirm-assign-button'));

    await waitFor(() => expect(bodies).toEqual([{ marketplaceId: 'mk-1', horseId: 7 }]));
    expect(await screen.findByTestId('trainer-assigned')).toHaveTextContent(/Ada Vane now trains/);
  });

  // Equoria-pmaaa: a hired offer leaves the cached list at once; the page still knows them.
  it('keeps the name of the trainer just hired, though the offer has left the list', async () => {
    stubReads();
    let hired = false;
    server.use(
      http.get(MARKETPLACE, () =>
        HttpResponse.json({
          success: true,
          data: { trainers: hired ? [] : [offer], refreshCost: 50, canRefreshFree: false },
        })
      ),
      http.post(HIRE, () => {
        hired = true;
        return HttpResponse.json({ success: true, data: { trainer: { id: 1 } } }, { status: 201 });
      })
    );
    const user = userEvent.setup();
    renderAt('/trainers/offers/mk-1?horseId=7');
    await user.click(await screen.findByTestId('assign-trainer-button'));
    await user.click(await screen.findByTestId('confirm-assign-button'));

    const news = await screen.findByTestId('trainer-assigned');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(news).toHaveTextContent('Ada Vane now trains Thunder.');
    expect(screen.getByRole('heading', { level: 1, name: 'Ada Vane' })).toBeInTheDocument();
  });

  it('with no horse in view it asks which horse before it will assign', async () => {
    stubReads();
    const user = userEvent.setup();
    renderAt('/trainers/offers/mk-1');

    await user.click(await screen.findByTestId('assign-trainer-button'));
    const dialog = await screen.findByTestId('assign-trainer-dialog');
    const confirm = within(dialog).getByTestId('confirm-assign-button');
    expect(confirm).toBeDisabled();
    const picker = await within(dialog).findByRole('combobox', { name: /which horse/i });
    await waitFor(() =>
      expect(within(picker).getByRole('option', { name: /Comet/ })).toBeInTheDocument()
    );
    expect(within(picker).queryByRole('option', { name: /Old Bess/ })).not.toBeInTheDocument();
    await user.selectOptions(picker, '9');
    expect(confirm).toBeEnabled();
  });

  it('says so when the trainer is no longer on offer', async () => {
    stubReads();
    renderAt('/trainers/offers/gone');

    expect(await screen.findByText('Trainer Not Found')).toBeInTheDocument();
    expect(screen.queryByTestId('assign-trainer-button')).not.toBeInTheDocument();
  });
});

describe('TrainerPage — a hired trainer (Equoria-r8a6h q82)', () => {
  it('shows the hired trainer and assigns it to the chosen horse', async () => {
    stubReads();
    const bodies: unknown[] = [];
    server.use(
      http.post(ASSIGN, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ success: true, data: {} }, { status: 201 });
      })
    );
    const user = userEvent.setup();
    renderAt('/trainers/10?horseId=9');

    expect(await screen.findByRole('heading', { level: 1, name: 'Bram Holt' })).toBeInTheDocument();
    expect(screen.getByTestId('trainer-fee')).toHaveTextContent(/175/);
    expect(screen.getByTestId('trainer-fit')).toHaveTextContent('Coming soon');

    await user.click(screen.getByTestId('assign-trainer-button'));
    const dialog = await screen.findByTestId('assign-trainer-dialog');
    await user.click(within(dialog).getByTestId('confirm-assign-button'));

    await waitFor(() => expect(bodies).toEqual([{ trainerId: 10, horseId: 9 }]));
    expect(await screen.findByTestId('trainer-assigned')).toBeInTheDocument();
  });
});

describe('TrainerPage — one trainer, many horses (Equoria-sriba)', () => {
  it('assigns a trainer who already has a horse, and will not offer that horse again', async () => {
    stubReads();
    const bodies: unknown[] = [];
    server.use(
      http.get(ASSIGN, () =>
        HttpResponse.json({
          success: true,
          data: [
            { id: 1, trainerId: 10, horseId: 7, horseName: 'Thunder', isActive: true },
            { id: 2, trainerId: 44, horseId: 9, horseName: 'Comet', isActive: true },
          ],
        })
      ),
      http.post(ASSIGN, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ success: true, data: {} }, { status: 201 });
      })
    );
    const user = userEvent.setup();
    renderAt('/trainers/10');
    await user.click(await screen.findByTestId('assign-trainer-button'));
    const dialog = await screen.findByTestId('assign-trainer-dialog');
    expect(
      await within(dialog).findByRole('option', { name: 'Thunder (already with this trainer)' })
    ).toBeDisabled();
    await user.selectOptions(within(dialog).getByRole('combobox', { name: /which horse/i }), '9');
    await user.click(within(dialog).getByTestId('confirm-assign-button'));
    await waitFor(() => expect(bodies).toEqual([{ trainerId: 10, horseId: 9 }]));
  });

  it.each([
    [ASSIGN, '/trainers/10?horseId=9', 'alreadyOnHorse', /already assigned to this horse/i],
    [ASSIGN, '/trainers/10?horseId=9', undefined, /pairing didn't go through/i],
    [HIRE, '/trainers/offers/mk-1?horseId=9', 'horseRetired', /retired horses \(21 and over\)/i],
  ])('a refusal says what is wrong (%s %s %s)', async (url, page, code, words) => {
    stubReads();
    server.use(
      http.post(url, () =>
        HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT', code }, { status: 400 })
      )
    );
    const user = userEvent.setup();
    renderAt(page.replace('mk-1', offer.marketplaceId));
    await user.click(await screen.findByTestId('assign-trainer-button'));
    const dialog = await screen.findByTestId('assign-trainer-dialog');
    await user.click(within(dialog).getByTestId('confirm-assign-button'));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(words);
    expect(alert).not.toHaveTextContent(/highlighted|RAW-SERVER-TEXT/i);
  });
});

describe('TrainerPage — a horse that has a trainer (Equoria-sriba)', () => {
  const trains = (trainerId: number, trainerName: string, horseId: number) => ({
    id: horseId,
    trainerId,
    trainerName,
    horseId,
    horseName: horses.find((h) => h.id === horseId)?.name,
    isActive: true,
  });
  const stubAssignments = (held: ReturnType<typeof trains>[]) =>
    server.use(http.get(ASSIGN, () => HttpResponse.json({ success: true, data: [...held] })));
  const openDialogAt = async (url: string) => {
    const user = userEvent.setup();
    renderAt(url);
    await user.click(await screen.findByTestId('assign-trainer-button'));
    return { user, dialog: await screen.findByTestId('assign-trainer-dialog') };
  };
  const replaced = 'Now with Ada Finch, who will be replaced';

  it.each([
    ['a hired trainer', '/trainers/10?horseId=9'],
    ['a trainer for hire', '/trainers/offers/mk-1?horseId=9'],
  ])('%s: says who the horse in view would lose', async (_who, url) => {
    stubReads();
    stubAssignments([trains(44, 'Ada Finch', 9)]);
    const { dialog } = await openDialogAt(url);

    expect(await within(dialog).findByText(replaced)).toBeInTheDocument();
    expect(within(dialog).getByTestId('confirm-assign-button')).toBeEnabled();
  });

  it('says so for the horse picked in the list, and nothing for a free horse', async () => {
    stubReads();
    stubAssignments([trains(44, 'Ada Finch', 9)]);
    const { user, dialog } = await openDialogAt('/trainers/10');
    const pick = within(dialog).getByRole('combobox', { name: /which horse/i });
    await within(dialog).findByRole('option', { name: 'Comet' });

    await user.selectOptions(pick, '7');
    expect(within(dialog).queryByText(/who will be replaced/)).not.toBeInTheDocument();
    await user.selectOptions(pick, '9');
    expect(await within(dialog).findByText(replaced)).toBeInTheDocument();
  });

  it('will not send a horse in view that is already with them', async () => {
    stubReads();
    stubAssignments([trains(10, 'Bram Holt', 9)]);
    const { dialog } = await openDialogAt('/trainers/10?horseId=9');

    expect(await within(dialog).findByText('Already with this trainer')).toBeInTheDocument();
    expect(within(dialog).getByTestId('confirm-assign-button')).toBeDisabled();
  });

  it('after a refusal the assignments are read again and agree with the message', async () => {
    stubReads();
    const held: ReturnType<typeof trains>[] = [];
    stubAssignments(held);
    server.use(
      http.post(ASSIGN, () => {
        held.push(trains(10, 'Bram Holt', 9)); // given in another tab
        return HttpResponse.json(
          { success: false, message: 'RAW-SERVER-TEXT', code: 'alreadyOnHorse' },
          { status: 400 }
        );
      })
    );
    const { user, dialog } = await openDialogAt('/trainers/10?horseId=9');
    await user.click(within(dialog).getByTestId('confirm-assign-button'));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'They are already assigned to this horse.'
    );
    expect(await within(dialog).findByText('Already with this trainer')).toBeInTheDocument();
  });

  it('a trainer who has left in the meantime: the dialog goes and the page says so', async () => {
    stubReads();
    const staff = [hiredTrainer];
    server.use(
      http.get(HIRED, () => HttpResponse.json({ success: true, data: [...staff] })),
      http.post(ASSIGN, () => {
        staff.length = 0; // let go in another tab
        return HttpResponse.json(
          { success: false, message: 'RAW-SERVER-TEXT', code: 'staffRetired' },
          { status: 400 }
        );
      })
    );
    const { user, dialog } = await openDialogAt('/trainers/10?horseId=9');
    await user.click(within(dialog).getByTestId('confirm-assign-button'));

    expect(await screen.findByText('Trainer Not Found')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('TrainerPage — star level only (owner ruling q229, Equoria-wmjc0)', () => {
  it.each([
    ['/trainers/offers/mk-1', 'Ada Vane'],
    ['/trainers/10', 'Bram Holt'],
  ])('%s describes no old novice/developing/expert skill step', async (url, name) => {
    stubReads();
    renderAt(url);

    expect(await screen.findByRole('heading', { level: 1, name })).toBeInTheDocument();
    const page = screen.getByTestId('trainer-page');
    expect(page).not.toHaveTextContent(/specialties are not yet known|some specialties are known/i);
    expect(page).not.toHaveTextContent(/every specialty is known/i);
    expect(page).not.toHaveTextContent(/\bdeveloping\b/i);
    expect(screen.getByTestId('trainer-fee-note')).toHaveTextContent(
      'The fee is paid once each time this trainer trains one of your horses'
    );
  });
});

describe('TrainerPage — who trains the horse is not known yet (Equoria-hxt2t)', () => {
  const unknown = /We couldn't check who trains this horse now/;
  const adaTrainsComet = () =>
    HttpResponse.json({
      success: true,
      data: [
        {
          id: 1,
          trainerId: 44,
          trainerName: 'Ada Finch',
          horseId: 9,
          horseName: 'Comet',
          isActive: true,
        },
      ],
    });
  async function openDialog() {
    const user = userEvent.setup();
    renderAt('/trainers/10?horseId=9');
    await user.click(await screen.findByTestId('assign-trainer-button'));
    return { user, dialog: await screen.findByTestId('assign-trainer-dialog') };
  }

  it('while it is read the button is off and says why, then who is replaced is announced', async () => {
    stubReads();
    let open = () => {};
    const reading = new Promise<void>((resolve) => {
      open = resolve;
    });
    server.use(
      http.get(ASSIGN, async () => {
        await reading;
        return adaTrainsComet();
      })
    );
    const { dialog } = await openDialog();
    const status = within(dialog).getByRole('status');
    expect(status).toHaveTextContent('Checking who trains this horse...');
    expect(within(dialog).getByTestId('confirm-assign-button')).toBeDisabled();

    open();
    await waitFor(() =>
      expect(status).toHaveTextContent('Now with Ada Finch, who will be replaced')
    );
    // The same element said both, so a screen reader hears the change.
    expect(within(dialog).getByRole('status')).toBe(status);
    expect(within(dialog).getByTestId('confirm-assign-button')).toBeEnabled();
  });

  it('when the read fails it says so, offers Try Again, and does not stand in the way', async () => {
    stubReads();
    let calls = 0;
    server.use(
      http.get(ASSIGN, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 500 })
          : adaTrainsComet();
      })
    );
    const { user, dialog } = await openDialog();
    expect(await within(dialog).findByText(unknown)).toHaveTextContent(
      'If it has a trainer, they will be replaced.'
    );
    expect(within(dialog).getByTestId('confirm-assign-button')).toBeEnabled();
    expect(within(dialog).queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Try Again' }));
    expect(
      await within(dialog).findByText('Now with Ada Finch, who will be replaced')
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(unknown)).not.toBeInTheDocument();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it('a refused hire reads the lists again', async () => {
    stubReads();
    const reads = { offers: 0, assignments: 0, horses: 0 };
    server.use(
      http.get(MARKETPLACE, () => {
        reads.offers += 1;
        return undefined;
      }),
      http.get(ASSIGN, () => {
        reads.assignments += 1;
        return HttpResponse.json({ success: true, data: [] });
      }),
      http.get(HORSES, () => {
        reads.horses += 1;
        return undefined;
      }),
      http.post(HIRE, () =>
        HttpResponse.json(
          { success: false, message: 'RAW-SERVER-TEXT', code: 'horseRetired' },
          { status: 400 }
        )
      )
    );
    const user = userEvent.setup();
    renderAt('/trainers/offers/mk-1?horseId=9');
    await user.click(await screen.findByTestId('assign-trainer-button'));
    const confirm = await screen.findByTestId('confirm-assign-button');
    await waitFor(() => expect(confirm).toBeEnabled());
    expect(reads).toEqual({ offers: 1, assignments: 1, horses: 1 });
    await user.click(confirm);
    await waitFor(() => expect(reads).toEqual({ offers: 2, assignments: 2, horses: 2 }));
  });
});

describe('TrainerPage — no trainer for a foal under 3 (Equoria-ole5g, Q-DESK-864 A)', () => {
  it('offers the three-year-old and not the two-year-old', async () => {
    stubReads();
    server.use(
      http.get(HORSES, () =>
        HttpResponse.json({
          success: true,
          data: [
            { id: 13, name: 'Little Fern', breed: { id: 1, name: 'Thoroughbred' }, age: 2 },
            { id: 15, name: 'Grown Bramble', breed: { id: 1, name: 'Thoroughbred' }, age: 3 },
          ],
        })
      )
    );
    const user = userEvent.setup();
    renderAt('/trainers/offers/mk-1');

    await user.click(await screen.findByTestId('assign-trainer-button'));
    const dialog = await screen.findByTestId('assign-trainer-dialog');
    const picker = await within(dialog).findByRole('combobox', { name: /which horse/i });

    expect(
      await within(picker).findByRole('option', { name: 'Grown Bramble' })
    ).toBeInTheDocument();
    expect(within(picker).queryByRole('option', { name: /Little Fern/ })).not.toBeInTheDocument();
  });
});
