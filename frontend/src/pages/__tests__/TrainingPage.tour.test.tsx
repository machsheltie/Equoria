/**
 * The welcome tour on the Training Grounds (Equoria-dcpyc.12). Its card stands in the page, so
 * it is no pop-up: it takes no step of its own in history, ringed or not, and Back is the page's
 * alone. On a phone the page goes back to its list with a real Back: doing what the tour asks
 * must not end it, and neither does the player's own Back.
 *
 * Real page, tour, AuthProvider, BrowserRouter and history; only HTTP and the screen's width
 * are answered.
 */

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { BrowserRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../test/msw/server';
import OnboardingSpotlight from '@/components/onboarding/OnboardingSpotlight';
import { base } from '@/components/training/grounds/__tests__/fixtures';
import { AuthProvider } from '@/contexts/AuthContext';
import {
  newClient,
  onAPhone,
  row,
  serveStable,
  sheetName,
  sheets,
  trainButtons,
  trainIn,
} from './trainingGroundsPage';
import TrainingPage from '../TrainingPage';

const player = {
  id: 7,
  username: 'TourRider',
  email: 'tourrider@equoria.local',
  role: 'user',
  money: 5000,
  welcomeSeen: true,
  completedOnboarding: false,
  onboardingStep: 8,
};

/** The page at tour step 8. `skips` counts how often the tour was ended for good. */
function openOnTour() {
  const tour = { skips: 0 };
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ success: true, data: { user: player } })
    ),
    http.post(`${base}/api/v1/auth/complete-onboarding`, () => {
      tour.skips += 1;
      return HttpResponse.json({ success: true, message: 'ok', data: { completed: true } });
    })
  );
  const client = newClient();
  client.setQueryData(['profile'], { user: player });
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/training" element={<TrainingPage />} />
            <Route path="/world" element={<h1>World</h1>} />
          </Routes>
          <OnboardingSpotlight />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
  return tour;
}

const ringed = () => document.querySelector('[style*="onboarding-ring-pulse"]');
/** Lets a Back land, and an ending that should not happen reach the server. */
const settle = () => act(() => delay(300));
/** The tour rings its target, and has put no step in history that a Back would take. */
async function ringsWithoutAStep() {
  await waitFor(() => expect(ringed()).not.toBeNull());
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(window.history.state ?? {}).not.toHaveProperty('equoriaDialogEntry');
}
const pressBack = () => act(async () => window.history.back());
/** The tour's card, ringed or not: in the page's own flow it can lie over nothing. */
const standsInThePage = () => {
  const card = screen.getByRole('region', { name: 'Onboarding step 8 of 10' });
  expect(within(card).getByRole('button', { name: 'Next →' })).toBeInTheDocument();
  expect(screen.getAllByText('Step 8 of 10')).toHaveLength(1);
  expect(screen.getByTestId('training-page')).toContainElement(card);
  for (let box: Element | null = card; box; box = box.parentElement) {
    expect(['fixed', 'absolute', 'sticky']).not.toContain(getComputedStyle(box).position);
    expect(box.classList).not.toContain('fixed');
  }
};

beforeEach(() => {
  window.history.pushState(null, '', '/world');
  window.history.pushState(null, '', '/training');
});

describe('the welcome tour on a phone', () => {
  beforeEach(onAPhone);

  it('goes on after a horse is opened from the ringed row and left again', async () => {
    serveStable();
    const tour = openOnTour();
    await ringsWithoutAStep();
    await userEvent.click(await row('Elegant Beauty'));
    await sheetName('Elegant Beauty');
    await userEvent.click(screen.getByRole('button', { name: /Back to horses/ }));
    await waitFor(() => expect(sheets()).toHaveLength(0));
    await settle();
    expect(tour.skips).toBe(0);
    expect(window.location.search).toBe('');
    await ringsWithoutAStep();
  });

  it('leaves the page on one Back while the ring shows, and does not end', async () => {
    serveStable();
    const tour = openOnTour();
    await ringsWithoutAStep();
    await pressBack();
    expect(await screen.findByRole('heading', { name: 'World' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/world');
    await settle();
    expect(tour.skips).toBe(0);
    expect(screen.getByText('Step 8 of 10')).toBeInTheDocument();
  });

  it('goes on after a session', async () => {
    const stable = serveStable();
    const tour = openOnTour();
    await ringsWithoutAStep();
    await userEvent.click(await row('Elegant Beauty'));
    await waitFor(async () => expect(await trainIn('Elegant Beauty')).toBeEnabled());
    await userEvent.click(await trainIn('Elegant Beauty'));
    await waitFor(() => expect(sheets()).toHaveLength(0));
    expect(stable.sent).toHaveLength(1);
    await settle();
    expect(tour.skips).toBe(0);
    await ringsWithoutAStep();
  });

  it('rings nothing over an open horse, whose list is out of sight, but still speaks', async () => {
    serveStable();
    const tour = openOnTour();
    await ringsWithoutAStep();
    await userEvent.click(await row('Elegant Beauty'));
    await sheetName('Elegant Beauty');
    await waitFor(() => expect(ringed()).toBeNull());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Step 8 of 10')).toBeInTheDocument();

    // The player's own Back is the page's: to the list.
    await pressBack();
    await waitFor(() => expect(sheets()).toHaveLength(0));
    await settle();
    expect(tour.skips).toBe(0);
  });

  it('does not find the hidden row on a scroll, so one press leads back to the list', async () => {
    serveStable();
    // Slower than the tour's one look for its target: the horse is opened with no ring yet.
    server.use(
      http.get(`${base}/api/v1/training-grounds`, async () => {
        await delay(400);
      })
    );
    const tour = openOnTour();
    await userEvent.click(await row('Elegant Beauty'));
    await sheetName('Elegant Beauty');
    fireEvent.scroll(document.querySelector('.tg-sheet__lessons')!);
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(ringed()).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: /Back to horses/ }));
    await waitFor(() => expect(sheets()).toHaveLength(0));
    await settle();
    expect(tour.skips).toBe(0);
  });
});

describe('the tour’s card on this page', () => {
  it.each(['phone', 'computer'])('stands in the page, never over it, on a %s', async (size) => {
    if (size === 'phone') onAPhone();
    serveStable();
    openOnTour();
    // Before there is anything to ring, with a ring, and over an open horse.
    await screen.findByText('Step 8 of 10');
    expect(ringed()).toBeNull();
    standsInThePage();
    if (size === 'phone') await row('Elegant Beauty');
    else await waitFor(async () => expect(await trainIn('Elegant Beauty')).toBeEnabled());
    fireEvent(window, new Event('resize'));
    await ringsWithoutAStep();
    standsInThePage();
    await userEvent.click(await row('Bold Heritage'));
    await sheetName('Bold Heritage');
    await settle();
    standsInThePage();
  });

  describe('when the ringed button is scrolled out of its own side of the page', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('rings nothing, and Back is the page’s own again', async () => {
      // jsdom lays nothing out: the side stands at 300 to 700, the buttons at `top`.
      let top = 400;
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element
      ) {
        let at = [0, 768];
        if (this.matches('.tg-sheet__lessons')) at = [300, 700];
        if (this.matches('[data-onboarding-target]')) at = [top, top + 44];
        return { top: at[0], bottom: at[1], left: 0, width: 100, height: at[1] - at[0] } as DOMRect;
      });
      serveStable();
      const tour = openOnTour();
      await waitFor(async () => expect(await trainIn('Elegant Beauty')).toBeEnabled());
      const lessons = document.querySelector<HTMLElement>('.tg-sheet__lessons')!;
      lessons.style.overflowY = 'auto';
      fireEvent.scroll(lessons);
      await ringsWithoutAStep();

      top = 280;
      fireEvent.scroll(lessons);
      await waitFor(() => expect(ringed()).toBeNull());
      expect(screen.queryByRole('dialog')).toBeNull();
      standsInThePage();
      await settle();
      expect(window.history.state ?? {}).not.toHaveProperty('equoriaDialogEntry');
      await pressBack();
      await settle();
      expect(tour.skips).toBe(0);
    });
  });
});

describe('the welcome tour on a computer', () => {
  it('lets go of a trained horse, whose buttons are gone, and rings the next one', async () => {
    serveStable();
    const tour = openOnTour();
    await waitFor(async () => expect(await trainIn('Elegant Beauty')).toBeEnabled());
    // The tour looks once on arrival; a scroll makes it look again.
    fireEvent.scroll(document.querySelector('.tg-sheet__lessons')!);
    await ringsWithoutAStep();
    await userEvent.click(await trainIn('Elegant Beauty'));
    await waitFor(() => expect(trainButtons()).toHaveLength(0));
    await waitFor(() => expect(ringed()).toBeNull(), { timeout: 3000 });
    expect(screen.getByText('Step 8 of 10')).toBeInTheDocument();

    const horses = within(screen.getByRole('list', { name: 'Horses' }));
    await userEvent.click(await horses.findByRole('button', { name: /Bold Heritage/ }));
    await ringsWithoutAStep();
    expect(tour.skips).toBe(0);
  });
});
