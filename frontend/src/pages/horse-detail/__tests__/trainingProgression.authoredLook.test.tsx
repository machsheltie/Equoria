/**
 * The Progression and Training sections in the horse page's shared authored
 * look (Equoria-mz0at.9; UI-OVERHAUL-2026-12-04: no new Tailwind or shadcn).
 *
 * Real components and React Query; the network boundary is stubbed with MSW.
 */

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { describe, it, expect } from 'vitest';
import { server } from '@/test/msw/server';
import { MemoryRouter } from '@/test/utils';
import ProgressionTab from '../ProgressionTab';
import TrainingTab from '../TrainingTab';
import type { Horse } from '../HorseDetailPageTypes';

const horseId = 1;
const horse = {
  id: horseId,
  name: 'Comet',
  breed: 'Thoroughbred',
  age: 5,
  gender: 'Mare',
  dateOfBirth: '2021-01-01T00:00:00Z',
  healthStatus: 'Good',
  stats: {},
  disciplineScores: { dressage: 10 },
} as unknown as Horse;

const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const failed = () => HttpResponse.json({ success: false, message: 'boom' }, { status: 500 });

function stubReads({ fail = false, cooldown = false } = {}) {
  server.use(
    http.get('*/api/v1/horses/:horseId/xp', () =>
      fail
        ? failed()
        : ok({
            horseId,
            horseName: horse.name,
            currentXP: 2350,
            availableStatPoints: 2,
            nextStatPointAt: 3000,
            xpToNextStatPoint: 650,
            pointsPerStatPoint: 1000,
          })
    ),
    http.get('*/api/v1/horses/:horseId/discipline-scores', () =>
      fail ? failed() : ok({ disciplines: [{ discipline: 'Dressage', score: 42, level: 2 }] })
    ),
    http.get('*/api/v1/training/status/:horseId', () =>
      fail
        ? failed()
        : ok(
            cooldown
              ? [
                  {
                    discipline: 'dressage',
                    nextEligibleDate: new Date(Date.now() + 3 * 864e5).toISOString(),
                  },
                ]
              : []
          )
    ),
    http.get('*/api/v1/trainers/assignments', () =>
      ok([
        {
          id: 1,
          trainerId: 1,
          horseId,
          horseName: horse.name,
          trainerName: 'Alice Thornton',
          trainerPersonality: 'focused',
          trainerSessionRate: 250,
          startDate: '2026-01-01T00:00:00Z',
          isActive: true,
        },
      ])
    )
  );
}

function renderSection(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </MemoryRouter>
  );
}

/**
 * Every class the section itself puts on the page. The shared pieces it only
 * places (the fence-jump bar, the money and the trainer's personality badge)
 * keep their own look and are left out.
 */
function foreignClasses(root: HTMLElement): string[] {
  const shared = [
    root.querySelector('[role="progressbar"]')?.parentElement?.parentElement,
    ...root.querySelectorAll('[data-testid="currency"], [data-testid="trainer-personality"]'),
    ...root.querySelectorAll('[title]'),
  ].filter(Boolean) as Element[];
  return [...root.querySelectorAll('[class]')]
    .filter((element) => !shared.some((piece) => piece.contains(element)))
    .flatMap((element) => (element.getAttribute('class') ?? '').split(/\s+/).filter(Boolean))
    .filter((name) => !/^(horse-|discipline-|lucide($|-))/.test(name));
}

describe('Progression and Training wear the authored horse page look (mz0at.9)', () => {
  it('Progression renders no Tailwind or glass-panel class', async () => {
    stubReads();
    const { container } = renderSection(<ProgressionTab horse={horse} />);
    await screen.findByTestId('horse-points-count');
    await screen.findByTestId('discipline-score-Dressage');
    expect(foreignClasses(container)).toEqual([]);
  });

  it('Training renders no Tailwind or glass-panel class, with a discipline picked', async () => {
    stubReads();
    const { container } = renderSection(<TrainingTab horse={horse} />);
    await screen.findByTestId('training-status-ready');
    await screen.findByTestId('horse-trainer-link');
    await userEvent.click(screen.getByRole('button', { name: /select dressage/i }));
    expect(screen.getByTestId('train-button')).toHaveClass(
      'horse-page-button',
      'horse-page-button--primary'
    );
    expect(foreignClasses(container)).toEqual([]);
  });

  it('a picked discipline shows by aria-pressed on an authored choice', async () => {
    stubReads();
    renderSection(<TrainingTab horse={horse} />);
    const choice = await screen.findByRole('button', { name: /select dressage/i });
    expect(choice).toHaveClass('horse-page-choice');
    expect(choice).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(choice);
    expect(choice).toHaveAttribute('aria-pressed', 'true');
  });

  it('failed Points and score reads are danger notices with Try Again', async () => {
    stubReads({ fail: true });
    renderSection(<ProgressionTab horse={horse} />);
    for (const id of ['horse-points-error', 'discipline-scores-error']) {
      const notice = await screen.findByTestId(id);
      expect(notice).toHaveClass('horse-page-notice', 'horse-page-notice--danger');
      expect(within(notice).getByRole('button', { name: 'Try Again' })).toHaveClass(
        'horse-page-button'
      );
    }
  });

  it('a failed training status read is a danger notice with Try Again', async () => {
    stubReads({ fail: true });
    renderSection(<TrainingTab horse={horse} />);
    const notice = await screen.findByTestId('training-status-error');
    expect(notice).toHaveClass('horse-page-notice', 'horse-page-notice--danger');
    expect(within(notice).getByRole('button', { name: 'Try Again' })).toHaveClass(
      'horse-page-button'
    );
  });

  it('the Discipline Scores are shared ledger rows', async () => {
    stubReads();
    renderSection(<ProgressionTab horse={horse} />);
    const value = await screen.findByTestId('discipline-score-Dressage');
    expect(value).toHaveClass('horse-page-ledger__value');
    expect(value.closest('.horse-page-ledger__row')?.parentElement).toHaveClass(
      'horse-page-ledger'
    );
    expect(value).toHaveTextContent('42Level 2');
  });
});
