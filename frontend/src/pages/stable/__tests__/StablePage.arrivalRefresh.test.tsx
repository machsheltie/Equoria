/**
 * A Stable Rounds arrival must not present a previous eligibility answer as
 * current after the server's refresh fails (Equoria-7ho8q.6.9 release review).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { stableHomeQueryKey } from '@/hooks/api/useStableHome';
import { trainingQueryKeys } from '@/hooks/api/useTraining';
import { cards, fails, nowSays, open, panel, screenIs, seen, serve } from './stablePageHelpers';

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
