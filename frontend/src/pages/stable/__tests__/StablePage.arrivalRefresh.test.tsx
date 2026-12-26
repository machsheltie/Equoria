/**
 * A Stable Rounds arrival must not present a previous eligibility answer as
 * current after the server's refresh fails (Equoria-7ho8q.6.9 release review).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { onlineManager } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { stableHomeQueryKey } from '@/hooks/api/useStableHome';
import { trainingQueryKeys } from '@/hooks/api/useTraining';
import { server } from '@/test/msw/server';
import {
  cards,
  fails,
  nowSays,
  go,
  horse,
  open,
  panel,
  screenIs,
  seen,
  serve,
  tab,
} from './stablePageHelpers';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  screenIs(1440);
});
afterEach(() => vi.restoreAllMocks());

describe('refreshing a previously answered roster arrival', () => {
  const cases = [
    {
      show: 'can-train',
      label: 'Can Train',
      expected: ['Aster', 'Dune'],
      empty: 'No horse is ready to train right now.',
      queryKey: trainingQueryKeys.trainable('playerA'),
      failRefresh: () => nowSays({ trainable: fails }),
      nextAnswer: () => nowSays({ trainable: [{ id: 5, canTrain: true }] }),
    },
    {
      show: 'breedable-mares',
      label: 'Breedable Mares',
      expected: ['Elm', 'Aster'],
      empty: 'No mare is ready to breed right now.',
      queryKey: stableHomeQueryKey,
      failRefresh: () => nowSays({ stableHome: fails }),
      nextAnswer: () => nowSays({ stableHome: { enteredShows: [], breedableMareIds: [5] } }),
    },
  ];

  it.each(cases)(
    '$show: hides stale eligibility after a failed refresh, then uses the new answer',
    async ({ show, label, expected, empty, queryKey, failRefresh, nextAnswer }) => {
      const user = userEvent.setup();
      serve({ stableHome: { enteredShows: [], breedableMareIds: [1, 5] } });
      open(`/?show=${show}`);
      const note = () => screen.getByTestId('roster-arrival');
      await waitFor(() => expect(cards()).toEqual(expected));
      expect(note()).toHaveTextContent(`${label}: 2 of 5`);
      const previous = seen.queries.getQueryData(queryKey);
      expect(previous).toBeDefined();

      failRefresh();
      await act(async () => {
        await seen.queries.refetchQueries({ queryKey, exact: true });
      });
      // React Query really retained the old answer; this is not an initial-load error.
      expect(seen.queries.getQueryData(queryKey)).toEqual(previous);
      expect(seen.queries.getQueryState(queryKey)?.status).toBe('error');

      await waitFor(() => {
        expect(within(panel()).getByRole('alert')).toHaveTextContent(
          'This list could not be loaded'
        );
      });
      expect(cards()).toEqual([]);
      expect(note()).toHaveTextContent(`${label}: – of 5`);
      expect(screen.queryByText(empty)).not.toBeInTheDocument();
      expect(seen.address).toBe(`/?show=${show}`);

      nextAnswer();
      await user.click(within(panel()).getByRole('button', { name: 'Try Again' }));
      await waitFor(() => expect(cards()).toEqual(['Elm']));
      expect(note()).toHaveTextContent(`${label}: 1 of 5`);
      expect(within(panel()).queryByRole('alert')).not.toBeInTheDocument();
      expect(seen.address).toBe(`/?show=${show}`);
    }
  );
});

describe('Can Train without a connection (Equoria-f1gh2)', () => {
  afterEach(() => void onlineManager.setOnline(true));

  it('ends in Try Again, not on the waiting cards, and loads once she is back', async () => {
    const user = userEvent.setup();
    serve();
    open('/');
    await waitFor(() => expect(cards()).toHaveLength(5));
    await waitFor(() =>
      expect(seen.queries.getQueryData(trainingQueryKeys.trainable('playerA'))).toBeDefined()
    );
    // The horses and the player are known; only the training read is new.
    await go('/world');
    seen.queries.removeQueries({ queryKey: trainingQueryKeys.all });

    onlineManager.setOnline(false);
    server.use(
      http.get('*/api/v1/training/trainable/:userId', () => HttpResponse.error(), { once: true })
    );
    await go('/?show=can-train');
    expect(await within(panel()).findByRole('alert')).toHaveTextContent(
      'This list could not be loaded'
    );

    onlineManager.setOnline(true);
    await user.click(within(panel()).getByRole('button', { name: 'Try Again' }));
    await waitFor(() => expect(cards()).toEqual(['Aster', 'Dune']));
  });
});

describe('inside a list from a link (Equoria-7ho8q.4)', () => {
  const note = () => screen.getByTestId('roster-arrival');
  const openCanTrain = async () => {
    open('/?show=can-train');
    await waitFor(() => expect(cards()).toEqual(['Aster', 'Dune']));
  };

  it('search, tabs and filters work, and the line keeps counting the whole list', async () => {
    const user = userEvent.setup();
    serve();
    await openCanTrain();
    const search = screen.getByRole('searchbox', { name: 'Find a horse' });
    await user.type(search, 'du');
    expect(cards()).toEqual(['Dune']);
    await user.clear(search);
    await user.click(tab('Mares'));
    expect(cards()).toEqual(['Aster']);
    await user.click(tab('All'));
    await user.click(screen.getByRole('button', { name: 'Needs Care' }));
    expect(cards()).toEqual(['Dune']);
    expect(note()).toHaveTextContent('Can Train: 2 of 5');
  });

  it('says that a choice emptied it, not that the work is done', async () => {
    const user = userEvent.setup();
    serve({ trainable: [{ id: 1, canTrain: true }] });
    open('/?show=can-train');
    await waitFor(() => expect(cards()).toEqual(['Aster']));
    await user.click(screen.getByRole('button', { name: 'Needs Care' }));
    expect(within(panel()).getByRole('heading')).toHaveTextContent(/match/);
    expect(panel()).not.toHaveTextContent('No horse is ready to train right now.');
    await user.click(screen.getByRole('button', { name: 'Needs Care' }));

    await user.click(tab('Colts'));
    expect(panel()).toHaveTextContent('The one horse on this list is waiting under All.');
  });

  it.each([
    ['needs-care', 'Everyone is looked after for now.'],
    ['can-train', 'No horse is ready to train right now.'],
    ['breedable-mares', 'No mare is ready to breed right now.'],
  ])('%s: a finished list says so on a tab and under a search too', async (show, words) => {
    const user = userEvent.setup();
    serve({ horses: [horse(1, 'Aster')], trainable: [{ id: 1, canTrain: false }] });
    open(`/?show=${show}`);
    expect(await screen.findByText(words)).toBeInTheDocument();

    await user.click(tab('Mares'));
    expect(panel()).toHaveTextContent(words);
    expect(panel()).not.toHaveTextContent(/match/);

    await user.type(screen.getByRole('searchbox', { name: 'Find a horse' }), 'as');
    expect(panel()).toHaveTextContent(words);
    expect(panel()).not.toHaveTextContent(/match/);
  });

  it('claims no work done for a stable with no horses', async () => {
    serve({ horses: [], trainable: [] });
    open('/?show=needs-care');
    expect(await screen.findByText('Your stalls are ready')).toBeInTheDocument();
    expect(screen.queryByText('Everyone is looked after for now.')).not.toBeInTheDocument();
  });
});
