/**
 * ChampionshipScene (Equoria-km1aw; Q-DESK-1165 A).
 *
 * Real AuthProvider, router, QueryClient and "While you were away". The server is a small
 * stateful stand-in at the HTTP boundary (MSW) that remembers which wins were seen; the real one
 * is proved in backend/modules/competition/__tests__/championshipScene.integration.test.mjs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { AuthProvider } from '@/contexts/AuthContext';
import { WhileYouWereGone } from '@/components/hub/WhileYouWereGone';
import { useEventStream } from '@/hooks/api/useEventStream';
import { endSession } from '@/lib/sessionEnd';
import { server } from '@/test/msw/server';
import type { ChampionshipSceneView } from '@/lib/api/championshipScenes';
import { ChampionshipScene } from './ChampionshipScene';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const win = (horseId: number, horseName: string): ChampionshipSceneView => ({
  horseId,
  horseName,
  breed: null,
  imageUrl: null,
  championshipName: 'Dressage Championship, week of February 1',
});

let waiting: ChampionshipSceneView[];
let marked: number[];
/** How often the page asked the server for the scenes. */
let asked: number;
let failure: number | null;
let completedOnboarding: boolean;
let queryClient: QueryClient;
/** Who the server says is signed in. */
let playerId: string;

const rider = { id: 'u-1', username: 'Rider', email: 'r@example.com', completedOnboarding: true };

/** `signedIn`: the profile as a sign-in on this page leaves it, about to be read again. */
function visit(signedIn?: { user: typeof rider }, besides?: ReactNode) {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (signedIn) {
    queryClient.setQueryData(['profile'], signedIn);
    void queryClient.invalidateQueries({ queryKey: ['profile'] });
  }
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter>
          <WhileYouWereGone />
          <ChampionshipScene />
          {besides}
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

const theScene = () => screen.findByRole('dialog', { name: /Moonflower|Juniper/ });
const settled = () => waitFor(() => expect(queryClient.isFetching()).toBe(0));
/** Every save the page has started, one still under way too. */
const savesStarted = () => queryClient.getMutationCache().getAll().length;
/** The last save is over, so its wait no longer holds a press back. */
const takesPresses = async () => {
  await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled());
};

beforeEach(() => {
  waiting = [win(1, 'Moonflower')];
  marked = [];
  asked = 0;
  failure = null;
  completedOnboarding = true;
  playerId = 'u-1';
  localStorage.clear();
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({
        data: {
          user: {
            id: playerId,
            username: 'Rider',
            email: 'r@example.com',
            completedOnboarding,
            championshipSceneWaiting: waiting.length > 0,
          },
        },
      })
    ),
    http.get(`${base}/api/v1/championship-scenes`, () => {
      asked += 1;
      return HttpResponse.json({ success: true, data: { scenes: waiting } });
    }),
    http.post(`${base}/api/v1/championship-scenes/:horseId/seen`, ({ params }) => {
      if (failure !== null) {
        return HttpResponse.json({ success: false, message: 'no' }, { status: failure });
      }
      const horseId = Number(params.horseId);
      marked.push(horseId);
      waiting = waiting.filter((scene) => scene.horseId !== horseId);
      return HttpResponse.json({ success: true, data: { horseId, scenes: waiting } });
    })
  );
});

afterEach(() => {
  queryClient.clear();
  onlineManager.setOnline(true);
});

/** The history entry the open pop-up holds, so that Back closes it and the page stays. */
const holdsBack = () =>
  waitFor(() => expect(window.history.state?.equoriaDialogEntry).toBeDefined());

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

  it('does not let a held Escape use up the next horse', async () => {
    waiting = [win(1, 'Moonflower'), win(2, 'Juniper')];
    visit();
    await theScene();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper'));
    await takesPresses();
    fireEvent.keyDown(document, { key: 'Escape', repeat: true });
    expect(savesStarted()).toBe(1);
    await settled();
    expect(marked).toEqual([1]);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper');
  });

  it('saves on every Back, for the next horse too, and never moves the page', async () => {
    window.history.pushState(null, '', '/before');
    window.history.pushState(null, '', '/here');
    waiting = [win(1, 'Moonflower'), win(2, 'Juniper')];
    visit();
    await theScene();
    await holdsBack();
    window.history.back();
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper'));
    await holdsBack();
    window.history.back();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(marked).toEqual([1, 2]);
    expect(window.location.pathname).toBe('/here');
  });

  it('holds the page on a second Back after a failed save', async () => {
    window.history.pushState(null, '', '/before');
    window.history.pushState(null, '', '/here');
    failure = 500;
    visit();
    await theScene();
    await holdsBack();
    window.history.back();
    await screen.findByText(/Press Continue to try again/);
    await holdsBack();
    failure = null;
    window.history.back();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(marked).toEqual([1]);
    expect(window.location.pathname).toBe('/here');
  });

  it('says so when the browser is offline, and saves on a later press', async () => {
    visit();
    await theScene();
    server.use(
      http.post(`${base}/api/v1/championship-scenes/:horseId/seen`, () => HttpResponse.error(), {
        once: true,
      })
    );
    onlineManager.setOnline(false);
    const button = screen.getByRole('button', { name: 'Continue' });
    await userEvent.click(button);
    expect(await screen.findByText(/Connection problem\. Press Continue/)).toBeInTheDocument();
    expect(button).toBeEnabled();
    expect(marked).toEqual([]);

    onlineManager.setOnline(true);
    await userEvent.click(button);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(marked).toEqual([1]);
  });

  it('stands a painted horse in the scene in its own coat, with nothing to explain', async () => {
    const imageUrl = '/images/breeds/abacoBarb/bloodbay.webp';
    waiting = [{ ...win(1, 'Moonflower'), imageUrl, breed: 'Abaco Barb' }];
    visit();
    const scene = await theScene();
    expect(scene.querySelector('.championship-scene__horse')).toHaveAttribute('src', imageUrl);
    expect(scene).not.toHaveTextContent(/portrait/);
  });

  it("stands the breed's picture in for the horse's own coat, and says so", async () => {
    waiting = [{ ...win(1, 'Moonflower'), breed: 'Thoroughbred' }];
    visit();
    const scene = await theScene();
    expect(scene.querySelector('.championship-scene__horse')).toHaveAttribute(
      'src',
      '/images/breeds/cutout/thoroughbred.webp'
    );
    expect(scene).toHaveAccessibleDescription(
      /First Championship win.*Dressage Championship.*This picture stands in until this horse's own portrait is painted\./
    );
  });

  it('shows no horse for a breed not painted yet: the ribbon, the name and why', async () => {
    waiting = [{ ...win(1, 'Moonflower'), breed: 'Shire' }];
    visit();
    const scene = await theScene();
    expect(scene.querySelector('img')).toBeNull();
    // Nothing stands in for the horse: no letter, no other breed.
    expect(scene.querySelector('.championship-scene__stand')).toBeNull();
    expect(screen.getByRole('img', { name: 'Gold ribbon' })).toBeInTheDocument();
    expect(scene).toHaveAccessibleName('Moonflower');
    expect(scene).toHaveAccessibleDescription(
      /First Championship win.*Dressage Championship.*This horse's portrait is still being painted\./
    );
  });

  it('says so when the picture will not load, and shows no broken one', async () => {
    waiting = [{ ...win(1, 'Moonflower'), breed: 'Thoroughbred' }];
    visit();
    const scene = await theScene();
    fireEvent.error(scene.querySelector('.championship-scene__horse')!);
    expect(scene.querySelector('img')).toBeNull();
    expect(scene).toHaveAccessibleDescription(/This horse's picture did not load\./);
  });

  it('shows two wins one after the other, and a double-click does not skip the second', async () => {
    waiting = [win(1, 'Moonflower'), win(2, 'Juniper')];
    visit();
    expect(await theScene()).toHaveAccessibleName('Moonflower');
    const button = screen.getByRole('button', { name: 'Continue' });
    fireEvent.click(button, { detail: 1 });
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper'));
    await takesPresses();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }), { detail: 2 });
    expect(savesStarted()).toBe(1);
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

  it('takes no press meant for the page it opens over, and takes one a moment later', async () => {
    // The player is on the page, nothing waiting; the night's win arrives as they return.
    waiting = [];
    visit();
    await waitFor(() =>
      expect(queryClient.getQueryData(['championship-scenes', 'u-1'])).toBeDefined()
    );
    await settled();
    // The clock is held still, so the three presses fall in that first moment on any machine.
    const clock = vi.spyOn(performance, 'now').mockReturnValue(60_000);
    waiting = [win(1, 'Moonflower')];
    fireEvent(window, new Event('visibilitychange'));
    await theScene();
    const button = screen.getByRole('button', { name: 'Continue' });
    await waitFor(() => expect(button).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    await userEvent.keyboard('{Escape}');
    // No save was even started, and the keyboard is still in the scene.
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Moonflower');
    expect(button).toHaveFocus();

    clock.mockReturnValue(60_800);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(marked).toEqual([1]);
    clock.mockRestore();
  });

  /** Holds the list of waiting wins back, so the page can be used before the scene opens. */
  function holdTheList() {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(`${base}/api/v1/championship-scenes`, async () => {
        asked += 1;
        await held;
        return HttpResponse.json({ success: true, data: { scenes: waiting } });
      })
    );
    return () => release();
  }

  /**
   * The scene has just opened and the clock stands at 60 000: Enter, Space and Escape start no
   * save and leave the keyboard where it is. A moment later Enter goes on.
   */
  async function takesNoPressUntilAMomentLater(clock: { mockReturnValue: (ms: number) => void }) {
    await theScene();
    const button = screen.getByRole('button', { name: 'Continue' });
    await waitFor(() => expect(button).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    await userEvent.keyboard('{Escape}');
    expect(savesStarted()).toBe(0);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Moonflower');
    expect(button).toHaveFocus();

    clock.mockReturnValue(60_800);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(marked).toEqual([1]);
  }

  // A press of each kind alone: a screen reader's activation may send only the click.
  it.each([
    ['a key', () => fireEvent.keyDown(document.body, { key: 'a' })],
    ['a finger or the mouse', () => fireEvent.pointerDown(document.body)],
    ['a click alone', () => fireEvent.click(document.body)],
  ])('pauses when %s used the page before its first list came', async (_, useThePage) => {
    const release = holdTheList();
    visit();
    await waitFor(() => expect(asked).toBe(1));
    useThePage();
    const clock = vi.spyOn(performance, 'now').mockReturnValue(60_000);
    release();
    await takesNoPressUntilAMomentLater(clock);
    clock.mockRestore();
  });

  it('pauses after the press that closed "While you were away"', async () => {
    localStorage.setItem(
      'equoria-last-visit:u-1',
      new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString()
    );
    visit();
    await screen.findByRole('dialog', { name: 'While you were away' });
    await settled();
    const clock = vi.spyOn(performance, 'now').mockReturnValue(60_000);
    await userEvent.keyboard('{Escape}');
    await takesNoPressUntilAMomentLater(clock);
    clock.mockRestore();
  });

  it("does not hold the next player's button for a save the last one left unanswered", async () => {
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.post(
        `${base}/api/v1/championship-scenes/1/seen`,
        async () => {
          await held;
          // Another win of the first player still waits.
          const scenes = [win(3, 'Clover')];
          return HttpResponse.json({ success: true, data: { horseId: 1, scenes } });
        },
        { once: true }
      )
    );
    const page = visit();
    await theScene();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled());

    // The sign-in ends in another tab, and another player signs in on this page.
    playerId = 'u-2';
    waiting = [win(2, 'Juniper')];
    await act(async () => endSession(queryClient, 'signed-out-elsewhere'));
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper'));
    answer();
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    await settled();
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper');
    expect(queryClient.getQueryData(['championship-scenes', 'u-1'])).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(marked).toEqual([2]);

    page.unmount();
    endSession(queryClient, 'expired'); // the next test's page starts with nobody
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

describe('what the scene asks of the server', () => {
  const profileAgain = () => queryClient.refetchQueries({ queryKey: ['profile'] });
  const pageReady = async () => {
    await waitFor(() => expect(queryClient.getQueryData(['profile'])).toBeDefined());
    await settled();
  };

  it('makes no request when the profile says that nothing is waiting', async () => {
    waiting = [];
    visit();
    await pageReady();
    await profileAgain();
    await settled();
    expect(asked).toBe(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('waits for the profile answer after signing in, which leaves the yes/no out', async () => {
    const waits = [false, true];
    for (const championshipSceneWaiting of waits) {
      asked = 0;
      waiting = championshipSceneWaiting ? [win(1, 'Moonflower')] : [];
      let answer = () => {};
      server.use(
        http.get(`${base}/api/v1/auth/profile`, async () => {
          await new Promise<void>((resolve) => {
            answer = resolve;
          });
          return HttpResponse.json({ data: { user: { ...rider, championshipSceneWaiting } } });
        })
      );
      const page = visit({ user: rider });
      await waitFor(() => expect(queryClient.isFetching()).toBe(1));
      // The one read under way is the profile's own.
      expect(asked).toBe(0);
      answer();
      await waitFor(() => expect(queryClient.isFetching()).toBe(0));
      if (championshipSceneWaiting) {
        // The scene was there from the start: its first press counts.
        await theScene();
        await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
        await waitFor(() => expect(marked).toEqual([1]));
      }
      expect(asked).toBe(championshipSceneWaiting ? 1 : 0);
      page.unmount();
      queryClient.clear();
    }
  });

  it('makes one request when a scene is waiting, and none more once it is seen', async () => {
    visit();
    await theScene();
    await settled();
    expect(asked).toBe(1);

    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await profileAgain();
    await settled();
    expect(asked).toBe(1);
  });

  it('makes one request for a scene that waits behind "While you were away"', async () => {
    localStorage.setItem(
      'equoria-last-visit:u-1',
      new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString()
    );
    visit();
    await screen.findByRole('dialog', { name: 'While you were away' });
    await settled();
    expect(asked).toBe(0);
    await userEvent.keyboard('{Escape}');
    await theScene();
    await settled();
    expect(asked).toBe(1);
  });

  it('opens for a win that a later profile answer tells of, after one request, each time', async () => {
    waiting = [];
    visit();
    await pageReady();

    waiting = [win(1, 'Moonflower')];
    await profileAgain();
    expect(await theScene()).toHaveAccessibleName('Moonflower');
    await settled();
    expect(asked).toBe(1);

    // Seen in another tab; then the next horse wins.
    waiting = [];
    fireEvent(window, new Event('visibilitychange'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    waiting = [win(2, 'Juniper')];
    await profileAgain();
    expect(await theScene()).toHaveAccessibleName('Juniper');
    await settled();
    expect(asked).toBe(3);
  });

  it('is not misled by a profile answer from before the scene was seen', async () => {
    visit();
    await theScene();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const old = queryClient.getQueryData<{ user: object }>(['profile'])!;
    const tell = (championshipSceneWaiting: boolean) =>
      act(async () => {
        queryClient.setQueryData(['profile'], {
          user: { ...old.user, championshipSceneWaiting },
        });
      });
    await tell(true);
    await waitFor(() => expect(asked).toBe(2));
    await settled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // And the next win is still told of.
    waiting = [win(2, 'Juniper')];
    await profileAgain();
    expect(await theScene()).toHaveAccessibleName('Juniper');
    expect(asked).toBe(3);
  });

  it('is not misled by a list asked for before a win and answered after the profile told of it', async () => {
    waiting = [];
    visit();
    await pageReady();
    // The player returns to the tab: the list is read, and its answer is slow.
    let answer = () => {};
    server.use(
      http.get(
        `${base}/api/v1/championship-scenes`,
        async () => {
          asked += 1;
          const scenes = waiting;
          await new Promise<void>((resolve) => {
            answer = resolve;
          });
          return HttpResponse.json({ success: true, data: { scenes } });
        },
        { once: true }
      )
    );
    fireEvent(window, new Event('visibilitychange'));
    await waitFor(() => expect(asked).toBe(1));

    waiting = [win(1, 'Moonflower')];
    await profileAgain();
    answer();
    expect(await theScene()).toHaveAccessibleName('Moonflower');
    await settled();
    expect(asked).toBe(2);
  });

  it('does not ask once more when that list has come again before the page is drawn', async () => {
    waiting = [];
    visit();
    await pageReady();
    let answer = () => {};
    server.use(
      http.get(
        `${base}/api/v1/championship-scenes`,
        async () => {
          asked += 1;
          await new Promise<void>((resolve) => {
            answer = resolve;
          });
          return HttpResponse.json({ success: true, data: { scenes: [] } });
        },
        { once: true }
      )
    );
    fireEvent(window, new Event('visibilitychange'));
    await waitFor(() => expect(asked).toBe(1));

    waiting = [win(1, 'Moonflower')];
    // Inside one act nothing is drawn until its end: the profile's yes and the list come together.
    await act(async () => {
      await profileAgain();
      answer();
      await vi.waitFor(() => expect(asked).toBe(2));
      await vi.waitFor(() => expect(queryClient.isFetching()).toBe(0));
    });
    expect(await theScene()).toHaveAccessibleName('Moonflower');
    await settled();
    expect(asked).toBe(2);
  });

  it('shows a win the profile told of while the scene before it was open', async () => {
    visit();
    await theScene();
    await settled();
    waiting = [win(1, 'Moonflower'), win(2, 'Juniper')];
    await profileAgain();
    expect(asked).toBe(1);

    // The answer to the save names it: no further request.
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper'));
    await settled();
    expect(asked).toBe(1);
  });

  it('shows a win that only a list still under way at the save would have told of', async () => {
    visit();
    await theScene();
    await settled();
    let answer = () => {};
    server.use(
      http.get(
        `${base}/api/v1/championship-scenes`,
        async () => {
          asked += 1;
          await new Promise<void>((resolve) => {
            answer = resolve;
          });
          return HttpResponse.json({ success: true, data: { scenes: [] } });
        },
        { once: true }
      )
    );
    // The player returns to the tab; no live event told this page of the second win.
    waiting = [win(1, 'Moonflower'), win(2, 'Juniper')];
    fireEvent(window, new Event('visibilitychange'));
    await waitFor(() => expect(asked).toBe(2));

    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(marked).toEqual([1]));
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper'));
    answer();
    await settled();
    expect(asked).toBe(3);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper');
  });
});

/** The browser's live connection, driven by hand; the server's half is proved in the backend. */
class LiveConnection extends EventTarget {
  static last: LiveConnection;
  readyState = 1;
  onmessage = null;
  constructor() {
    super();
    LiveConnection.last = this;
  }
  close() {}
}

describe('a win that settles while the player stays on the page', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function LiveUpdates() {
    useEventStream({ playerId: 'u-1' });
    return null;
  }
  const hear = () =>
    act(async () => {
      LiveConnection.last.dispatchEvent(new Event('competitionPlacement'));
    });

  it('opens when the live event of the settled show comes, not at the one of the placing', async () => {
    vi.stubGlobal('EventSource', LiveConnection);
    waiting = [];
    visit(undefined, <LiveUpdates />);
    await waitFor(() => expect(queryClient.getQueryData(['profile'])).toBeDefined());
    await settled();

    // The placing is paid; the show still owes the others, so nothing waits yet.
    await hear();
    await settled();
    expect(asked).toBe(0);

    waiting = [win(1, 'Moonflower')];
    await hear();
    expect(await theScene()).toHaveAccessibleName('Moonflower');
    await settled();
    expect(asked).toBe(1);
  });
});
