import React from 'react';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '../../../test/msw/server';
import { MemoryRouter } from '../../../test/utils';
import OverviewTab from '../OverviewTab';
import { HorseVisitContext } from '../horseVisitContext';
import type { Horse } from '../HorseDetailPageTypes';
import type { HorseVisit } from '@/lib/api/studs';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * Equoria-0l0tq (owner request 2026-10-23): Current Status shows Health and
 * Hunger status bars (five levels, always labelled) and Last Shod / Last
 * Trained / Last Groomed dates. Shod more than a week ago glows red; Trained and
 * Groomed glow green when the SERVER says the horse can be trained / groomed now.
 * Driven against HTTP-level MSW overrides of the real /overview endpoint.
 *
 * Owner request 2026-10-28 (Equoria-2w4yo) changed this section's contract: the
 * old heading "Current Status" is now "Horse Details", and the facts from the
 * removed line under the horse's name (Color, Breed — provisional, q206 —
 * Markings, Temperament) sit directly below Age / Date of Birth / Gender.
 *
 * Owner rulings 2026-10-28 changed it again: Breed moves above Age (q206, it
 * was provisionally after Color), and the Color row carries the coat's shade,
 * "Dark Bay" (Q-DESK-814, was q214).
 *
 * Owner ruling 2026-10-28 (Equoria-67yn9, supersedes q217) changed it once
 * more: Last Trained and Last Groomed left Horse Details for the Care Team,
 * on the Assigned Trainer and Assigned Groom lines. Old contract: both dates
 * were the last two rows of Horse Details.
 */

const HORSE: Horse = {
  id: 7,
  name: 'TestFixture-Comet',
  breed: 'Thoroughbred',
  age: 5,
  gender: 'Mare',
  dateOfBirth: '2021-01-01T00:00:00Z',
  healthStatus: 'Excellent',
  stats: {} as Horse['stats'],
  disciplineScores: {},
  displayedHealth: 'Good',
  feedHealth: 'Fair',
};

const daysAgoIso = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

const overview = (data: Record<string, unknown>) =>
  server.use(
    http.get(`${base}/api/v1/horses/:id/overview`, () => HttpResponse.json({ success: true, data }))
  );

const renderTab = (horse: Horse = HORSE) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <OverviewTab horse={horse} />
      </QueryClientProvider>
    </MemoryRouter>
  );
};

describe('OverviewTab Horse Details (Equoria-2w4yo)', () => {
  const detailed: Horse = {
    ...HORSE,
    temperament: 'Spirited',
    phenotype: { colorName: 'Dapple Grey' },
    markings: { faceMarking: 'blaze', legMarkings: { frontLeft: 'sock' } },
  };

  it('is titled "Horse Details", no longer "Current Status"', () => {
    overview({ lastShod: null, lastTrainedAt: null, lastGroomed: null });
    renderTab(detailed);
    expect(screen.getByRole('heading', { name: 'Horse Details' })).toBeInTheDocument();
    expect(screen.queryByText('Current Status')).not.toBeInTheDocument();
  });

  it('lists Breed above Age, and Color, Markings and Temperament below Age, Date of Birth and Gender', async () => {
    overview({ lastShod: null, lastTrainedAt: null, lastGroomed: null });
    renderTab(detailed);
    await screen.findByTestId('last-shod');

    const section = screen.getByRole('region', { name: 'Horse Details' });
    const labels = within(section)
      .getAllByRole('term')
      .map((dt) => dt.textContent);
    expect(labels).toEqual([
      'Breed',
      'Age',
      'Date of Birth',
      'Gender',
      'Color',
      'Markings',
      'Temperament',
      'Last Shod',
    ]);

    // The visible color from the phenotype, the breed by name, the markings in
    // their authored words, the temperament as stored and shown before.
    expect(screen.getByTestId('horse-detail-color')).toHaveTextContent(/^Dapple Grey$/);
    expect(screen.getByTestId('horse-detail-breed')).toHaveTextContent(/^Thoroughbred$/);
    expect(screen.getByTestId('markings-face-value')).toHaveTextContent('Blaze');
    expect(screen.getByTestId('markings-legs')).toHaveTextContent('FL: Sock');
    expect(screen.queryByTestId('markings-panel-title')).not.toBeInTheDocument();
    expect(screen.getByTestId('horse-temperament-value')).toHaveTextContent('Spirited');
  });

  it('reads the coat shade on the Color row, e.g. "Dark Bay" (Q-DESK-814, was q214)', () => {
    overview({ lastShod: null, lastTrainedAt: null, lastGroomed: null });
    renderTab({ ...detailed, phenotype: { colorName: 'Bay', shade: 'dark' } });
    expect(screen.getByTestId('horse-detail-color')).toHaveTextContent(/^Dark Bay$/);
  });

  it('hides the plain "standard" shade: Color reads just "Bay" (q239)', () => {
    overview({ lastShod: null, lastTrainedAt: null, lastGroomed: null });
    renderTab({ ...detailed, phenotype: { colorName: 'Bay', shade: 'standard' } });
    expect(screen.getByTestId('horse-detail-color')).toHaveTextContent(/^Bay$/);
  });

  it('adds the white pattern that shows, and nothing else, to the color (Q-DESK-1088 A)', () => {
    overview({ lastShod: null, lastTrainedAt: null, lastGroomed: null });
    // The game admin's record holds the raw flags; only the server's word is read.
    const phenotype = { colorName: 'Chestnut', hasFrameOvero: true, hasSabino: true };
    const { unmount } = renderTab({ ...detailed, phenotype, whitePattern: 'Sabino' });
    expect(screen.getByTestId('horse-detail-color')).toHaveTextContent(/^Chestnut Sabino$/);
    unmount();
    renderTab({ ...detailed, phenotype, whitePattern: null });
    expect(screen.getByTestId('horse-detail-color')).toHaveTextContent(/^Chestnut$/);
  });

  it('says "not recorded" for a legacy horse with no color, markings or temperament', () => {
    overview({ lastShod: null, lastTrainedAt: null, lastGroomed: null });
    renderTab({ ...HORSE, phenotype: null, markings: null, temperament: null });
    expect(screen.getByTestId('horse-detail-color')).toHaveTextContent(/^not recorded$/);
    expect(screen.getByTestId('horse-detail-markings')).toHaveTextContent(/^not recorded$/);
    expect(screen.getByTestId('horse-temperament-value')).toHaveTextContent(/^not recorded$/);
    expect(screen.queryByText(/unknown/i)).not.toBeInTheDocument();
  });

  it('opens the temperament reference from the Temperament row', async () => {
    overview({ lastShod: null, lastTrainedAt: null, lastGroomed: null });
    const onOpen = vi.fn();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <OverviewTab horse={detailed} onOpenTemperamentReference={onOpen} />
        </QueryClientProvider>
      </MemoryRouter>
    );
    await userEvent.click(screen.getByRole('button', { name: 'Open temperament reference' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe('OverviewTab Horse Details care status (Equoria-0l0tq)', () => {
  it('shows the Health Status and Hunger Status bars filled by level, each labelled', async () => {
    overview({ lastShod: null, lastTrainedAt: null, lastGroomed: null });
    renderTab();

    const health = screen.getByTestId('health-status-bar');
    expect(within(health).getByTestId('health-status-bar-label')).toHaveTextContent('Good');
    expect(within(health).getByRole('meter', { name: 'Health Status' })).toHaveAttribute(
      'aria-valuetext',
      'Good'
    );
    // Good fills three of five segments.
    const filled = (bar: HTMLElement, id: string) =>
      within(bar)
        .getAllByTestId(`${id}-segment`)
        .filter((s) => s.getAttribute('data-filled') === 'true').length;
    expect(filled(health, 'health-status-bar')).toBe(3);

    const hunger = screen.getByTestId('hunger-status-bar');
    expect(within(hunger).getByTestId('hunger-status-bar-label')).toHaveTextContent('Fair');
    expect(filled(hunger, 'hunger-status-bar')).toBe(2);
    expect(await screen.findByTestId('last-shod')).toBeInTheDocument();
  });

  it('glows Last Shod red when it was more than a week ago, and not within a week', async () => {
    overview({ lastShod: daysAgoIso(9), lastTrainedAt: null, lastGroomed: null });
    const { unmount } = renderTab();
    expect(await screen.findByTestId('last-shod')).toHaveAttribute('data-glow', 'overdue');
    // The date only, never the word "bad".
    expect(screen.getByTestId('last-shod').textContent).not.toMatch(/bad/i);
    unmount();

    overview({ lastShod: daysAgoIso(2), lastTrainedAt: null, lastGroomed: null });
    renderTab();
    expect(await screen.findByTestId('last-shod')).toHaveAttribute('data-glow', 'none');
  });

  it('shows Last Trained on the Assigned Trainer line and Last Groomed on the Assigned Groom line (Equoria-67yn9)', async () => {
    overview({ lastShod: null, lastTrainedAt: daysAgoIso(3), lastGroomed: null });
    renderTab();
    const trained = await screen.findByTestId('last-trained');
    expect(within(screen.getByTestId('care-team-trainer')).getByTestId('last-trained')).toBe(
      trained
    );
    expect(trained).toHaveTextContent(/^Last Trained: /);
    expect(
      within(await screen.findByTestId('care-team-groom')).getByTestId('last-groomed')
    ).toHaveTextContent('Last Groomed: Never');
    const details = screen.getByRole('region', { name: 'Horse Details' });
    expect(within(details).queryByTestId('last-trained')).not.toBeInTheDocument();
    expect(within(details).queryByTestId('last-groomed')).not.toBeInTheDocument();
  });

  it("glows Last Trained and Last Groomed green only when the server's verdict says now", async () => {
    overview({
      lastShod: daysAgoIso(1),
      lastTrainedAt: daysAgoIso(10),
      lastGroomed: daysAgoIso(1),
      canTrainNow: true,
      canGroomToday: false,
    });
    renderTab();
    expect(await screen.findByTestId('last-trained')).toHaveAttribute('data-glow', 'ready');
    expect(screen.getByTestId('last-groomed')).toHaveAttribute('data-glow', 'none');
    // Color is never the only signal.
    expect(screen.getByTestId('last-trained')).toHaveTextContent('(ready now)');
  });

  it('shows "Never" for a horse never trained and glows nothing when the verdict is unknown', async () => {
    overview({ lastShod: daysAgoIso(1), canTrainNow: null, canGroomToday: null });
    renderTab();
    const trained = await screen.findByTestId('last-trained');
    expect(trained).toHaveTextContent('Never');
    expect(trained).toHaveAttribute('data-glow', 'none');
  });

  it('shows an honest error with Try Again when the care status cannot be read', async () => {
    server.use(
      http.get(`${base}/api/v1/horses/:id/overview`, () =>
        HttpResponse.json({ success: false, message: 'boom' }, { status: 500 })
      )
    );
    renderTab();
    expect(await screen.findByTestId('care-status-error')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Try Again/i })).toBeInTheDocument();
    expect(screen.queryByTestId('last-trained')).not.toBeInTheDocument();
    expect(screen.queryByText(/boom/i)).not.toBeInTheDocument();
  });
});

/**
 * Equoria-8xxnf.16.4 (Q-DESK-1012 A): the server words a horse's mane, tail and
 * feathering as a list; the page prints it between Markings and Temperament, on
 * the owner's page and the visitor's alike. No list, no row.
 */
describe('OverviewTab hair lines (Equoria-8xxnf.16.4)', () => {
  const hairLines = [
    { label: 'Mane', value: 'Long, thick' },
    { label: 'Tail', value: 'Medium length, full' },
    { label: 'Feathering', value: 'Heavy' },
  ];

  const renderPage = (horse: Horse, visit: HorseVisit | null) => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <HorseVisitContext.Provider value={visit}>
            <OverviewTab horse={horse} />
          </HorseVisitContext.Provider>
        </QueryClientProvider>
      </MemoryRouter>
    );
  };

  const terms = () =>
    within(screen.getByRole('region', { name: 'Horse Details' }))
      .getAllByRole('term')
      .map((dt) => dt.textContent);

  const values = () =>
    within(screen.getByRole('region', { name: 'Horse Details' }))
      .getAllByRole('definition')
      .map((dd) => dd.textContent);

  it.each([
    ['owner', null],
    ['visitor', {} as HorseVisit],
  ])('shows each line in order between Markings and Temperament (%s)', (_who, visit) => {
    overview({ lastShod: null });
    renderPage({ ...HORSE, hairLines }, visit);
    const labels = terms();
    const markings = labels.indexOf('Markings');
    expect(labels.slice(markings, markings + 5)).toEqual([
      'Markings',
      'Mane',
      'Tail',
      'Feathering',
      'Temperament',
    ]);
    expect(values().slice(markings + 1, markings + 4)).toEqual([
      'Long, thick',
      'Medium length, full',
      'Heavy',
    ]);
  });

  it.each([
    ['owner, no list', undefined, null],
    ['owner, empty list', [], null],
    ['visitor, empty list', [], {} as HorseVisit],
  ])('adds no row when no line is sent (%s)', (_who, sent, visit) => {
    overview({ lastShod: null });
    renderPage({ ...HORSE, hairLines: sent }, visit);
    const labels = terms();
    expect(labels[labels.indexOf('Markings') + 1]).toBe('Temperament');
  });
});
