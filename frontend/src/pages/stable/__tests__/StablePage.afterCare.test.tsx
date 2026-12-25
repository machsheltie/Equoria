/**
 * Back on the stable page after a horse was groomed (Equoria-7ho8q.6.9 release
 * review, I1). The way back is inside the game, so nothing reloads: the groom itself
 * must have the list read again. The page, the list and the groom hook are the real
 * ones; only the server's answers are given.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClientProvider } from '@tanstack/react-query';
import { Link, MemoryRouter, Route, Routes, useParams } from 'react-router';
import { useGroomHorse } from '@/hooks/api/useGroomCare';
import { createAppQueryClient } from '@/lib/queryClient';
import { server } from '@/test/msw/server';
import StablePage from '../StablePage';
import { beside, card, daysAgo, horse, nowSays, screenIs, serve } from './stablePageHelpers';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  screenIs(1440);
});
afterEach(() => vi.restoreAllMocks());

/** The horse's page as far as grooming goes: one press, and the way home. */
function GroomingPage() {
  const groom = useGroomHorse(Number(useParams().id));
  return (
    <>
      <button type="button" onClick={() => groom.mutate({})}>
        Groom Horse
      </button>
      {groom.isSuccess && <p>Groomed</p>}
      {groom.isError && <p>Not groomed</p>}
      <Link to="/">Home</Link>
    </>
  );
}

const toGroom = () => beside()!.querySelector('[data-kind="groomed"] dd');
const groomDots = () =>
  card('Aster')
    .querySelector('[data-kind="groomed"] .stable-card__dots')!
    .getAttribute('data-dots');

describe('after grooming, going home inside the game', () => {
  it.each([
    ['the groom went through', 'Groomed', () => HttpResponse.json({ success: true, data: {} })],
    [
      'the horse had been groomed elsewhere',
      'Not groomed',
      () => HttpResponse.json({ success: false, message: 'Groomed today' }, { status: 409 }),
    ],
  ])('%s: the card and the count have moved', async (_what, outcome, answer) => {
    const user = userEvent.setup();
    serve({ horses: [horse(1, 'Aster', { lastGroomed: daysAgo(5) })] });
    server.use(
      http.post(`${base}/api/v1/grooms/care/1/groom`, () => {
        nowSays({ horses: [horse(1, 'Aster')] });
        return answer();
      })
    );
    render(
      <QueryClientProvider client={createAppQueryClient()}>
        <MemoryRouter>
          <Routes>
            <Route path="/" element={<StablePage />} />
            <Route path="/horses/:id" element={<GroomingPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(toGroom()).toHaveTextContent('1'));
    expect(card('Aster')).toHaveAccessibleName(/needs [^.]*groom/i);
    expect(groomDots()).toBe('0');

    await user.click(card('Aster'));
    await user.click(screen.getByRole('button', { name: 'Groom Horse' }));
    expect(await screen.findByText(outcome)).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Home' }));

    await waitFor(() => expect(toGroom()).toHaveTextContent('0'));
    expect(card('Aster')).not.toHaveAccessibleName(/needs [^.]*groom/i);
    expect(groomDots()).toBe('5');
    expect(within(beside()!).queryByText(/grooming due/i)).not.toBeInTheDocument();
  });
});
