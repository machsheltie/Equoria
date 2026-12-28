/**
 * ChampionshipScene (Equoria-km1aw; Q-DESK-1165 A).
 *
 * Real AuthProvider, router, QueryClient and "While you were away". The server is a small
 * stateful stand-in at the HTTP boundary (MSW) that remembers which wins were seen; the real one
 * is proved in backend/modules/competition/__tests__/championshipScene.integration.test.mjs.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { AuthProvider } from '@/contexts/AuthContext';
import { WhileYouWereGone } from '@/components/hub/WhileYouWereGone';
import { server } from '@/test/msw/server';
import { ChampionshipScene } from './ChampionshipScene';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const win = (horseId: number, horseName: string) => ({
  horseId,
  horseName,
  breed: null,
  imageUrl: null,
  championshipName: 'Dressage Championship, week of February 1',
});

let waiting: ReturnType<typeof win>[];
let marked: number[];
let failure: number | null;
let completedOnboarding: boolean;
let queryClient: QueryClient;

function visit() {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter>
          <WhileYouWereGone />
          <ChampionshipScene />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

const theScene = () => screen.findByRole('dialog', { name: /Moonflower|Juniper/ });
const settled = () => waitFor(() => expect(queryClient.isFetching()).toBe(0));

beforeEach(() => {
  waiting = [win(1, 'Moonflower')];
  marked = [];
  failure = null;
  completedOnboarding = true;
  localStorage.clear();
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({
        data: {
          user: { id: 'u-1', username: 'Rider', email: 'r@example.com', completedOnboarding },
        },
      })
    ),
    http.get(`${base}/api/v1/championship-scenes`, () =>
      HttpResponse.json({ success: true, data: { scenes: waiting } })
    ),
    http.post(`${base}/api/v1/championship-scenes/:horseId/seen`, ({ params }) => {
      if (failure !== null) {
        return HttpResponse.json({ success: false, message: 'no' }, { status: failure });
      }
      const horseId = Number(params.horseId);
      marked.push(horseId);
      waiting = waiting.filter((scene) => scene.horseId !== horseId);
      return HttpResponse.json({ success: true, data: { horseId } });
    })
  );
});

afterEach(() => queryClient.clear());

describe('ChampionshipScene', () => {
  it('shows the horse, its Championship, a gold ribbon and one button, then never again', async () => {
    const first = visit();
    const scene = await theScene();
    expect(scene).toHaveAccessibleDescription(/First Championship win.*Dressage Championship/);
    expect(screen.getByRole('img', { name: 'Gold ribbon' })).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1);

    const button = screen.getByRole('button', { name: 'Continue' });
    await waitFor(() => expect(button).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(marked).toEqual([1]);

    first.unmount();
    visit();
    await waitFor(() =>
      expect(queryClient.getQueryData(['championship-scenes', 'u-1'])).toBeDefined()
    );
    await settled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('stays, and says so, when the save fails; the same button tries again', async () => {
    failure = 500;
    visit();
    await theScene();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText(/Press Continue to try again/)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Moonflower' })).toBeInTheDocument();

    failure = null;
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(marked).toEqual([1]);
  });

  it('has the button focused again after a failed save, so the keyboard can retry', async () => {
    let answer = () => {};
    server.use(
      http.post(`${base}/api/v1/championship-scenes/:horseId/seen`, async () => {
        await new Promise<void>((resolve) => {
          answer = resolve;
        });
        return HttpResponse.json({ success: false, message: 'no' }, { status: 500 });
      })
    );
    visit();
    const scene = await theScene();
    const button = screen.getByRole('button', { name: 'Continue' });
    await waitFor(() => expect(button).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(button).toBeDisabled());
    // A browser takes focus off a button that is disabled; jsdom does not, so do it here.
    scene.focus();
    answer();
    await screen.findByText(/Press Continue to try again/);
    await waitFor(() => expect(button).toHaveFocus());
  });

  it('saves on Escape too', async () => {
    visit();
    await theScene();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(marked).toEqual([1]);
  });

  it('shows two wins one after the other, and a double-click does not skip the second', async () => {
    waiting = [win(1, 'Moonflower'), win(2, 'Juniper')];
    visit();
    expect(await theScene()).toHaveAccessibleName('Moonflower');
    const button = screen.getByRole('button', { name: 'Continue' });
    fireEvent.click(button, { detail: 1 });
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper'));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }), { detail: 2 });
    await settled();
    expect(marked).toEqual([1]);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper');

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }), { detail: 1 });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(marked).toEqual([1, 2]);
  });

  it('goes away when the player returns to a tab whose scene was seen in another', async () => {
    visit();
    await theScene();
    waiting = [];
    fireEvent(window, new Event('visibilitychange'));
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(marked).toEqual([]);
  });

  it('lets the player go when the horse no longer exists', async () => {
    failure = 404;
    visit();
    await theScene();
    waiting = [];
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('waits until "While you were away" is dismissed', async () => {
    localStorage.setItem(
      'equoria-last-visit:u-1',
      new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString()
    );
    visit();
    expect(await screen.findByRole('dialog', { name: 'While you were away' })).toBeInTheDocument();
    await settled();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);

    await userEvent.keyboard('{Escape}');
    expect(await theScene()).toHaveAccessibleName('Moonflower');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('waits while the player is still on the guided tour', async () => {
    completedOnboarding = false;
    visit();
    await waitFor(() => expect(queryClient.getQueryData(['profile'])).toBeDefined());
    await settled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
