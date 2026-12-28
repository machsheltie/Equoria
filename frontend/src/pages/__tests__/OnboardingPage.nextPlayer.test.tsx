/**
 * The next player on the same browser tab starts onboarding afresh (Equoria-eo9ac, Equoria-eo9ac.1).
 *
 * Contract change: a roster place used to come back with its page number, so the first-claim
 * test expected `page: 2`. Commit 34145236f (Equoria-7ho8q.6.10) took the numbered pages out:
 * a place saved with `page` is still read, without it. Everything else is kept.
 */
import { beforeEach, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import {
  claimRosterPlace,
  forgetRosterPlace,
  readRosterPlace,
  rosterPlaceGeneration,
  saveRosterPlace,
} from '@/lib/rosterPlace';
import OnboardingPage from '../OnboardingPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const stepKey = 'equoria-onboarding-step';
const horseKey = 'equoria-onboarding-horse';
const firstPlayer = '7';
const secondPlayer = '8';

function renderWizard(
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <OnboardingPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

async function enterHorseStep() {
  await userEvent.click(screen.getByTestId('onboarding-next'));
  return screen.findByRole('textbox', { name: 'Name Your Horse' });
}

async function saveFirstPlayerProgress() {
  const wizard = renderWizard();
  await userEvent.type(await enterHorseStep(), 'Midnight Comet');
  expect(sessionStorage.getItem(stepKey)).toBe('horse');
  expect(JSON.parse(sessionStorage.getItem(horseKey) ?? '{}')).toEqual({
    horseName: 'Midnight Comet',
  });
  wizard.unmount();
}

beforeEach(() => {
  sessionStorage.clear();
  claimRosterPlace(firstPlayer);
});

it('starts a different player at the welcome with their own choices in the same tab', async () => {
  await saveFirstPlayerProgress();
  claimRosterPlace(secondPlayer);

  renderWizard();
  expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
  expect(await enterHorseStep()).toHaveValue('');
});

it('discards an unowned legacy wizard draft on the first claim and keeps the roster place', async () => {
  sessionStorage.clear();
  sessionStorage.setItem(stepKey, 'horse');
  sessionStorage.setItem(horseKey, JSON.stringify({ horseName: 'Midnight Comet' }));
  sessionStorage.setItem('equoria-day1', 'true');
  const place = { search: 'breed=Thoroughbred', scroll: 50 };
  const generation = rosterPlaceGeneration();
  const savedWithPage = { ...place, page: 2 };
  saveRosterPlace(savedWithPage);

  claimRosterPlace(secondPlayer);

  expect(readRosterPlace()).toEqual(place);
  expect(rosterPlaceGeneration()).toBe(generation);
  expect(sessionStorage.getItem('equoria-day1')).toBe('true');
  expect([sessionStorage.getItem(stepKey), sessionStorage.getItem(horseKey)]).toEqual([null, null]);
  renderWizard();
  expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
  expect(await enterHorseStep()).toHaveValue('');
});

it('does not save a queued step after another player claims the tab', async () => {
  let releaseCatalog = () => {};
  const catalog = new Promise<void>((resolve) => (releaseCatalog = resolve));
  server.use(
    http.get(`${base}/api/v1/avatar/catalog`, async () => {
      await catalog;
      return HttpResponse.json({ success: true, data: { ready: false } });
    })
  );

  renderWizard();
  await userEvent.click(screen.getByTestId('onboarding-next'));
  try {
    expect(screen.getByTestId('onboarding-next')).toBeDisabled();
    claimRosterPlace(secondPlayer);
  } finally {
    releaseCatalog();
  }

  await screen.findByRole('heading', { name: 'Choose Your Horse' });
  expect(sessionStorage.getItem(stepKey)).toBeNull();
});

it('restores the saved step and horse after a reload or expired sign-in for the same player', async () => {
  await saveFirstPlayerProgress();

  claimRosterPlace(firstPlayer);
  const reloaded = renderWizard();
  expect(await screen.findByRole('textbox', { name: 'Name Your Horse' })).toHaveValue(
    'Midnight Comet'
  );
  reloaded.unmount();

  forgetRosterPlace();
  claimRosterPlace(firstPlayer);
  renderWizard();
  expect(await screen.findByRole('textbox', { name: 'Name Your Horse' })).toHaveValue(
    'Midnight Comet'
  );
});

// Another document claims the same tab without changing this document's generation.
function changeDocumentOwner() {
  sessionStorage.setItem('equoria:rosterOwner', secondPlayer);
  sessionStorage.setItem(stepKey, 'welcome');
  sessionStorage.setItem(horseKey, JSON.stringify({ horseName: 'Sunrise' }));
}

it('keeps the new horse when the earlier document edits its horse', async () => {
  renderWizard();
  const name = await enterHorseStep();
  changeDocumentOwner();
  await userEvent.type(name, 'Moon');
  expect(name).toHaveValue('Moon');
  expect(sessionStorage.getItem(horseKey)).toBe(JSON.stringify({ horseName: 'Sunrise' }));
});

it('does not start a finish from an earlier document', async () => {
  sessionStorage.setItem(stepKey, 'ready');
  const client = new QueryClient();
  renderWizard(client);
  changeDocumentOwner();
  await userEvent.click(screen.getByTestId('onboarding-next'));
  expect(client.getMutationCache().getAll()).toHaveLength(0);
});

it('leaves the new player’s choices intact when an earlier finish returns', async () => {
  sessionStorage.setItem(stepKey, 'ready');
  const client = new QueryClient();
  server.use(
    http.post(`${base}/api/v1/auth/advance-onboarding`, () => {
      changeDocumentOwner();
      return HttpResponse.json({ success: true, data: { step: 1, completed: false } });
    })
  );
  renderWizard(client);
  await userEvent.click(screen.getByTestId('onboarding-next'));
  await waitFor(() => expect(client.getMutationCache().getAll()[0]?.state.status).toBe('success'));
  expect(sessionStorage.getItem(stepKey)).toBe('welcome');
  expect(sessionStorage.getItem(horseKey)).toBe(JSON.stringify({ horseName: 'Sunrise' }));
  expect(sessionStorage.getItem('equoria-day1')).toBeNull();
});
