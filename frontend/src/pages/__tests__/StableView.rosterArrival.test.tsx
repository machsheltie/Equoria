/**
 * Arriving on the Horse Roster from a Stable Rounds line (Equoria-7ho8q.4,
 * Q-DESK-848 A): /stable?show=needs-care | can-train | breedable-mares.
 *
 * The number shown is the slate's: horseNeedsCare over GET /horses, `canTrain`
 * from GET /training/trainable, `breedableMareIds` from GET /stable-home. Real
 * StableView, hooks and API client; MSW only at the HTTP boundary.
 */

import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { server } from '@/test/msw/server';
import StableView from '../StableView';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const now = new Date().toISOString();

function horse(id: number, name: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    name,
    sex: 'Mare',
    ageYears: 6,
    age: 6,
    healthStatus: 'Good',
    displayedHealth: 'Good',
    breed: { id: 1, name: 'Thoroughbred' },
    lastFedDate: now,
    lastShod: now,
    lastGroomed: now,
    lastVettedDate: now,
    ...extra,
  };
}

const roster = [
  horse(1, 'Aster'),
  horse(2, 'Birch', { sex: 'Filly', ageYears: 2, lastFedDate: null }),
  horse(3, 'Cedar', { ageYears: 22, lastFedDate: null }), // retired: never needs care
  horse(4, 'Dune', { sex: 'Stallion', lastShod: null }),
  horse(5, 'Elm'),
];
const names = roster.map((h) => h.name);
const shown = () => names.filter((name) => screen.queryByText(name));

/** Serve the three reads the slate counts from; horses in pages of 200. */
function serve({
  horses = roster,
  canTrain = [1, 4],
  breedable = [1, 5],
}: { horses?: typeof roster; canTrain?: number[]; breedable?: number[] } = {}) {
  server.use(
    http.get(`${base}/api/v1/horses`, ({ request }) => {
      const second = new URL(request.url).searchParams.get('cursor') === 'page-2';
      const hasMore = !second && horses.length > 200;
      return HttpResponse.json({
        success: true,
        data: second ? horses.slice(200) : horses.slice(0, 200),
        pageInfo: { hasMore, nextCursor: hasMore ? 'page-2' : null },
      });
    }),
    http.get(`${base}/api/v1/training/trainable/:userId`, () =>
      HttpResponse.json({
        success: true,
        data: horses.map((h) => ({ id: h.id, name: h.name, canTrain: canTrain.includes(h.id) })),
      })
    ),
    http.get(`${base}/api/v1/stable-home`, () =>
      HttpResponse.json({ success: true, data: { openings: [], breedableMareIds: breedable } })
    )
  );
}

function HorsePageStandIn() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(-1)}>
      Go back
    </button>
  );
}

const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

function renderAt(path: string, qc = newClient()) {
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/stable" element={<StableView />} />
          <Route path="/horses/:id" element={<HorsePageStandIn />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const note = () => screen.getByTestId('roster-arrival');
const views = [
  { show: 'needs-care', label: 'Requires Care', expected: ['Birch', 'Dune'] },
  { show: 'can-train', label: 'Can Train', expected: ['Aster', 'Dune'] },
  { show: 'breedable-mares', label: 'Breedable Mares', expected: ['Aster', 'Elm'] },
];

describe('StableView opened from a Stable Rounds line (Equoria-7ho8q.4)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.each(views)(
    '$show opens on just those horses, says so, and Show All Horses lifts it',
    async ({ show, label, expected }) => {
      const user = userEvent.setup();
      serve();
      renderAt(`/stable?show=${show}`);

      await screen.findByText(expected[0]);
      expect(shown()).toEqual(expected);
      expect(note()).toHaveTextContent(`From your Stable Rounds: ${label}, 2 of 5`);
      expect(screen.getByText('2 horses')).toBeInTheDocument();

      await user.click(within(note()).getByRole('button', { name: 'Show All Horses' }));
      expect(shown()).toEqual(names);
      expect(screen.queryByTestId('roster-arrival')).not.toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'View All' })).toHaveFocus();
    }
  );

  it('ignores a view it does not know', async () => {
    serve();
    renderAt('/stable?show=secret-code');
    await screen.findByText('Aster');
    expect(shown()).toEqual(names);
    expect(screen.queryByTestId('roster-arrival')).not.toBeInTheDocument();
  });

  it('search, tabs and filters work inside the view', async () => {
    const user = userEvent.setup();
    serve();
    renderAt('/stable?show=can-train');
    await screen.findByText('Aster');

    await user.type(screen.getByRole('searchbox'), 'du');
    expect(shown()).toEqual(['Dune']);
    await user.clear(screen.getByRole('searchbox'));

    await user.click(screen.getByRole('tab', { name: 'Mares' }));
    expect(shown()).toEqual(['Aster']);

    await user.click(screen.getByRole('tab', { name: 'Colts' }));
    expect(screen.getByText('No colts on this list')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'View All' }));
    await user.click(screen.getByText('Refine roster'));
    await user.selectOptions(screen.getByLabelText('Health and care'), 'Needs care');
    expect(shown()).toEqual(['Dune']);
    // The note keeps counting the slate's line, not what is narrowed inside it.
    expect(note()).toHaveTextContent('Can Train, 2 of 5');
  });

  it('Show All Horses really shows them all: tab, search and filters lift, the order stays (Equoria-f1gh2)', async () => {
    const user = userEvent.setup();
    serve();
    renderAt('/stable?show=can-train');
    await screen.findByText('Aster');
    await user.selectOptions(screen.getByLabelText('Sort horses'), 'name-desc');
    await user.click(screen.getByRole('tab', { name: 'Colts' }));
    await user.type(screen.getByRole('searchbox'), 'du');
    await user.click(screen.getByText('Refine roster'));
    await user.selectOptions(screen.getByLabelText('Health and care'), 'Needs care');
    expect(shown()).toEqual([]);

    await user.click(within(note()).getByRole('button', { name: 'Show All Horses' }));
    expect(shown()).toEqual(names);
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.getByLabelText('Health and care')).toHaveDisplayValue(/any|all/i);
    const viewAll = screen.getByRole('tab', { name: 'View All' });
    expect(viewAll).toHaveAttribute('aria-selected', 'true');
    expect(viewAll).toHaveFocus();
    expect(screen.getByLabelText('Sort horses')).toHaveValue('name-desc');
    const cards = screen.getAllByRole('button', { name: /^View (Aster|Elm)$/ });
    expect(cards[0]).toHaveAccessibleName('View Elm');
  });

  it('keeps the view after opening a horse and going back', async () => {
    const user = userEvent.setup();
    serve();
    renderAt('/stable?show=breedable-mares');
    await user.click(await screen.findByRole('button', { name: 'View Elm' }));
    await user.click(screen.getByRole('button', { name: 'Go back' }));
    await screen.findByText('Elm');
    expect(shown()).toEqual(['Aster', 'Elm']);
    expect(note()).toHaveTextContent('Breedable Mares, 2 of 5');
  });

  it.each(views)('$show counts horses past the first page of 200', async ({ show, label }) => {
    const ids = [3, 150, 201, 230];
    const horses = Array.from({ length: 230 }, (_, i) =>
      horse(i + 1, `Horse ${i + 1}`, ids.includes(i + 1) ? { lastVettedDate: null } : {})
    );
    serve({ horses, canTrain: ids, breedable: ids });
    renderAt(`/stable?show=${show}`);

    await screen.findByText('Horse 230');
    expect(note()).toHaveTextContent(`${label}, 4 of 230`);
    expect(screen.getByText('4 horses')).toBeInTheDocument();
    for (const id of ids) expect(screen.getByText(`Horse ${id}`)).toBeInTheDocument();
  });

  it.each([
    { show: 'can-train', label: 'Can Train', path: 'training/trainable/:userId' },
    { show: 'breedable-mares', label: 'Breedable Mares', path: 'stable-home' },
  ])(
    '$show shows a dash, never 0 or the whole stable, until its read succeeds',
    async ({ show, label, path }) => {
      const user = userEvent.setup();
      serve();
      server.use(
        http.get(
          `${base}/api/v1/${path}`,
          () => HttpResponse.json({ message: 'Unavailable' }, { status: 503 }),
          { once: true }
        )
      );
      renderAt(`/stable?show=${show}`);
      expect(note()).toHaveTextContent(`${label}, — of —`);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Unable to Load This List');
      expect(note()).toHaveTextContent(`${label}, — of 5`);
      expect(shown()).toEqual([]);
      expect(screen.queryByText(/horses? found/)).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Try Again' }));
      await screen.findByText('Aster');
      expect(note()).toHaveTextContent(`${label}, 2 of 5`);
    }
  );

  it('says so when nothing is left on the list', async () => {
    serve({ canTrain: [] });
    renderAt('/stable?show=can-train');
    expect(await screen.findByText('No horses on this list')).toBeInTheDocument();
    expect(note()).toHaveTextContent('Can Train, 0 of 5');
    expect(shown()).toEqual([]);
  });
});

const filterSentence = /Your current filters returned nothing/;
const caredFor = roster.map((h) => ({ ...h, lastFedDate: now, lastShod: now }));
const spent = [
  { show: 'needs-care', sentence: 'Everyone is looked after for now.' },
  { show: 'can-train', sentence: 'No horse is ready to train right now.' },
  { show: 'breedable-mares', sentence: 'No mare is ready to breed right now.' },
];

describe('an empty Stable Rounds list speaks truly (Equoria-7ho8q.4)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.each(spent)(
    '$show with nothing left says so, even on a tab or under a search',
    async ({ show, sentence }) => {
      const user = userEvent.setup();
      serve({ horses: caredFor, canTrain: [], breedable: [] });
      renderAt(`/stable?show=${show}`);

      expect(await screen.findByText(sentence)).toBeInTheDocument();
      expect(screen.queryByText(filterSentence)).not.toBeInTheDocument();

      await user.click(screen.getByRole('tab', { name: 'Mares' }));
      expect(screen.getByText(sentence)).toBeInTheDocument();
      expect(screen.queryByText(filterSentence)).not.toBeInTheDocument();

      await user.type(screen.getByRole('searchbox'), 'as');
      expect(screen.getByText(sentence)).toBeInTheDocument();
      expect(screen.queryByText(filterSentence)).not.toBeInTheDocument();
    }
  );

  it.each([
    { canTrain: [1, 4], sentence: 'All 2 horses on this list are waiting under View All.' },
    { canTrain: [1], sentence: 'The one horse on this list is waiting under View All.' },
  ])(
    'an empty tab inside a list of $canTrain.length says where it is',
    async ({ canTrain, sentence }) => {
      const user = userEvent.setup();
      serve({ canTrain });
      renderAt('/stable?show=can-train');
      await screen.findByText('Aster');

      await user.click(screen.getByRole('tab', { name: 'Colts' }));
      expect(screen.getByText(sentence)).toBeInTheDocument();
      expect(screen.queryByText(filterSentence)).not.toBeInTheDocument();
    }
  );

  it('keeps the filter sentence when a filter is what emptied the list', async () => {
    const user = userEvent.setup();
    serve({ canTrain: [1] });
    renderAt('/stable?show=can-train');
    await screen.findByText('Aster');

    await user.click(screen.getByText('Refine roster'));
    await user.selectOptions(screen.getByLabelText('Health and care'), 'Needs care');
    expect(screen.getByText('No horses match these filters')).toBeInTheDocument();
    expect(screen.getByText(filterSentence)).toBeInTheDocument();
  });

  it('does not claim the work is done for a stable with no horses', async () => {
    const user = userEvent.setup();
    serve({ horses: [], canTrain: [], breedable: [] });
    renderAt('/stable?show=needs-care');
    await screen.findByText('Your stable is empty');

    await user.click(screen.getByRole('tab', { name: 'Mares' }));
    expect(screen.getByText('You have no horses in this category yet.')).toBeInTheDocument();
    expect(screen.queryByText('Everyone is looked after for now.')).not.toBeInTheDocument();
  });
});

describe('Can Train without a connection (Equoria-f1gh2)', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    onlineManager.setOnline(true);
  });

  it('ends in Try Again, not on the loading cards, and loads once she is back', async () => {
    const user = userEvent.setup();
    serve();
    // The horses and the player are already known; only the training read is new.
    const qc = newClient();
    const first = renderAt('/stable', qc);
    await screen.findByText('Aster');
    first.unmount();
    // Setup (Equoria-k219j): the Stable page now reads the training answer on
    // every visit, for its cards' marks (old: only for the Can Train view). Drop
    // that answer, so the training read is new again.
    qc.removeQueries({ queryKey: ['training'] });

    onlineManager.setOnline(false);
    server.use(
      http.get(`${base}/api/v1/training/trainable/:userId`, () => HttpResponse.error(), {
        once: true,
      })
    );
    renderAt('/stable?show=can-train', qc);
    expect(await screen.findByText('Unable to Load This List')).toBeInTheDocument();

    onlineManager.setOnline(true);
    await user.click(screen.getByRole('button', { name: 'Try Again' }));
    await screen.findByText('Aster');
    expect(shown()).toEqual(['Aster', 'Dune']);
  });
});
