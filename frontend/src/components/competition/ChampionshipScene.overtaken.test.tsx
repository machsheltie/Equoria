/**
 * ChampionshipScene (Equoria-km1aw): the list of scenes, the profile's yes or no and a save each
 * have an answer of their own, and these can cross. Whatever the order, a scene seen in another
 * tab is not shown again and a new win is not lost.
 *
 * Real AuthProvider, router and QueryClient, as in ChampionshipScene.test.tsx; the server is a
 * small stateful stand-in at the HTTP boundary (MSW) whose answers can be held back.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { AuthProvider } from '@/contexts/AuthContext';
import { WhileYouWereGone } from '@/components/hub/WhileYouWereGone';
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
let queryClient: QueryClient;
/** Who the server says is signed in. */
let playerId: string;

const profileOf = (championshipSceneWaiting: boolean) =>
  HttpResponse.json({
    data: {
      user: {
        id: playerId,
        username: 'Rider',
        email: 'r@example.com',
        completedOnboarding: true,
        championshipSceneWaiting,
      },
    },
  });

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
/** The last save is over, so its wait no longer holds a press back. */
const takesPresses = async () => {
  await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled());
};

beforeEach(() => {
  waiting = [win(1, 'Moonflower')];
  marked = [];
  asked = 0;
  playerId = 'u-1';
  localStorage.clear();
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () => profileOf(waiting.length > 0)),
    http.get(`${base}/api/v1/championship-scenes`, () => {
      asked += 1;
      return HttpResponse.json({ success: true, data: { scenes: waiting } });
    }),
    http.post(`${base}/api/v1/championship-scenes/:horseId/seen`, ({ params }) => {
      const horseId = Number(params.horseId);
      marked.push(horseId);
      waiting = waiting.filter((scene) => scene.horseId !== horseId);
      return HttpResponse.json({ success: true, data: { horseId } });
    })
  );
});

afterEach(() => {
  queryClient.clear();
});

describe('a list and a profile answer that cross each other', () => {
  const watches: MutationObserver[] = [];
  afterEach(() => {
    watches.splice(0).forEach((watch) => watch.disconnect());
  });

  /** Every horse the scene has shown from now on, one shown only for a moment too. */
  const horsesShown = () => {
    const names: string[] = [];
    const note = () => {
      const name = document.querySelector('.championship-scene__name')?.textContent;
      if (name && name !== names[names.length - 1]) names.push(name);
    };
    note();
    const watch = new MutationObserver(note);
    watch.observe(document.body, { childList: true, characterData: true, subtree: true });
    watches.push(watch);
    return names;
  };

  /** The next list tells of the wins waiting as it is asked for; its answer comes when let go. */
  const holdNextList = () => {
    let letGo = () => {};
    const held = new Promise<void>((resolve) => {
      letGo = resolve;
    });
    server.use(
      http.get(
        `${base}/api/v1/championship-scenes`,
        async () => {
          asked += 1;
          const scenes = waiting;
          await held;
          return HttpResponse.json({ success: true, data: { scenes } });
        },
        { once: true }
      )
    );
    return letGo;
  };

  const profileAgain = () => queryClient.refetchQueries({ queryKey: ['profile'] });
  const returnToTab = () => fireEvent(window, new Event('visibilitychange'));
  const listed = () =>
    queryClient
      .getQueryData<{ scenes: ChampionshipSceneView[] }>(['championship-scenes', 'u-1'])
      ?.scenes.map((scene) => scene.horseName);
  const quietPage = async () => {
    waiting = [];
    visit();
    await waitFor(() => expect(queryClient.getQueryData(['profile'])).toBeDefined());
    await settled();
  };

  it('does not show a horse seen in another tab when its list comes after a newer yes', async () => {
    await quietPage();
    const shown = horsesShown();
    waiting = [win(1, 'Moonflower')];
    const answer = holdNextList();
    returnToTab();
    await waitFor(() => expect(asked).toBe(1));

    // Moonflower is seen in another tab, Juniper wins, and the profile says yes.
    waiting = [win(2, 'Juniper')];
    await profileAgain();
    answer();
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper'));
    await settled();
    expect(shown).toEqual(['Juniper']);
    expect(listed()).toEqual(['Juniper']);
    expect(asked).toBe(2);
  });

  it('does not show it on a page load either, where the profile said yes all along', async () => {
    const answer = holdNextList();
    visit();
    const shown = horsesShown();
    await waitFor(() => expect(asked).toBe(1));

    waiting = [win(2, 'Juniper')];
    await profileAgain();
    answer();
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper'));
    await settled();
    expect(shown).toEqual(['Juniper']);
    expect(listed()).toEqual(['Juniper']);
    expect(asked).toBe(2);
  });

  it('does not show it when the newer answer is that nothing waits any more', async () => {
    await quietPage();
    const shown = horsesShown();
    waiting = [win(1, 'Moonflower')];
    const answer = holdNextList();
    returnToTab();
    await waitFor(() => expect(asked).toBe(1));

    waiting = [];
    await profileAgain();
    answer();
    await waitFor(() => expect(asked).toBe(2));
    await settled();
    expect(shown).toEqual([]);
    expect(listed()).toEqual([]);
    expect(asked).toBe(2);
  });

  it('shows a win that settled after the profile was asked, though that answer says no', async () => {
    await quietPage();
    let answerProfile = () => {};
    server.use(
      http.get(
        `${base}/api/v1/auth/profile`,
        async () => {
          await new Promise<void>((resolve) => {
            answerProfile = resolve;
          });
          return profileOf(false);
        },
        { once: true }
      )
    );
    const answersBefore = queryClient.getQueryState(['profile'])!.dataUpdateCount;
    const profileRead = profileAgain();
    const doNothing = answerProfile;
    await waitFor(() => expect(answerProfile).not.toBe(doNothing));
    waiting = [win(1, 'Moonflower')];
    const answer = holdNextList();
    returnToTab();
    await waitFor(() => expect(asked).toBe(1));
    answerProfile();
    await profileRead;
    expect(queryClient.getQueryState(['profile'])!.dataUpdateCount).toBe(answersBefore + 1);
    answer();
    expect(await theScene()).toHaveAccessibleName('Moonflower');
    await settled();
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Moonflower');
    expect(asked).toBeLessThanOrEqual(2);
  });

  it('takes the scene away when the profile says that it was seen elsewhere', async () => {
    visit();
    await theScene();
    await settled();
    waiting = [];
    await profileAgain();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await settled();
    expect(asked).toBe(2);
    expect(marked).toEqual([]);
  });

  it('trusts a list asked for after the newest yes, and does not ask twice', async () => {
    visit();
    await theScene();
    await settled();
    waiting = [win(1, 'Moonflower'), win(2, 'Juniper')];
    await profileAgain();
    returnToTab();
    await waitFor(() => expect(asked).toBe(2));
    await settled();
    expect(listed()).toEqual(['Moonflower', 'Juniper']);
    const shown = horsesShown();

    // The next horse follows from that same list.
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper'));
    await takesPresses();
    await settled();
    expect(shown).toEqual(['Moonflower', 'Juniper']);
    expect(asked).toBe(2);
  });

  it('does not take a late list that arrives while a save runs', async () => {
    visit();
    await theScene();
    await settled();
    const shown = horsesShown();
    waiting = [win(1, 'Moonflower'), win(2, 'Juniper')];
    const answer = holdNextList();
    returnToTab();
    await waitFor(() => expect(asked).toBe(2));

    let save = () => {};
    const held = new Promise<void>((resolve) => {
      save = resolve;
    });
    server.use(
      http.post(
        `${base}/api/v1/championship-scenes/1/seen`,
        async () => {
          await held;
          waiting = waiting.filter((scene) => scene.horseId !== 1);
          return HttpResponse.json({ success: true, data: { horseId: 1 } });
        },
        { once: true }
      )
    );
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled());

    // Juniper is seen in another tab and Clover wins; then the late list comes.
    waiting = [win(1, 'Moonflower'), win(3, 'Clover')];
    await profileAgain();
    answer();
    await settled();
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Moonflower');
    save();
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName('Clover'));
    await settled();
    expect(shown).toEqual(['Moonflower', 'Clover']);
    expect(asked).toBe(3);
  });

  it('does not go on to a horse of a list older than the newest yes', async () => {
    waiting = [win(1, 'Moonflower'), win(2, 'Juniper')];
    visit();
    await theScene();
    await settled();
    const shown = horsesShown();
    // Juniper is seen in another tab and Clover wins.
    waiting = [win(1, 'Moonflower'), win(3, 'Clover')];
    await profileAgain();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName('Clover'));
    await settled();
    expect(shown).toEqual(['Moonflower', 'Clover']);
    expect(asked).toBe(2);
  });

  it('does not go on to a horse whose list was being read again at the save', async () => {
    waiting = [win(1, 'Moonflower'), win(2, 'Juniper')];
    visit();
    await theScene();
    await settled();
    const shown = horsesShown();
    // Juniper was seen in the tab the player comes back from.
    waiting = [win(1, 'Moonflower')];
    const answer = holdNextList();
    returnToTab();
    await waitFor(() => expect(asked).toBe(2));
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(asked).toBe(3));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    answer();
    await settled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(shown).toEqual(['Moonflower']);
    expect(asked).toBe(3);
  });

  it('hears nothing more from a read that a save has stopped', async () => {
    visit();
    await theScene();
    await settled();
    waiting = [];
    const answerStopped = holdNextList();
    returnToTab();
    await waitFor(() => expect(asked).toBe(2));
    waiting = [win(2, 'Juniper')];
    const answer = holdNextList();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(asked).toBe(3));

    const profileAnswers = () => queryClient.getQueryState(['profile'])?.dataUpdateCount;
    const before = profileAnswers();
    await act(async () => {
      answerStopped();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(profileAnswers()).toBe(before);
    answer();
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper'));
    await settled();
    expect(asked).toBe(3);
  });

  it("does not show the last player's late list to the next one", async () => {
    const answer = holdNextList();
    const page = visit();
    const shown = horsesShown();
    await waitFor(() => expect(asked).toBe(1));

    playerId = 'u-2';
    waiting = [win(2, 'Juniper')];
    await act(async () => endSession(queryClient, 'signed-out-elsewhere'));
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName('Juniper'));
    answer();
    await settled();
    expect(shown).toEqual(['Juniper']);
    expect(asked).toBe(2);

    page.unmount();
    endSession(queryClient, 'expired'); // the next test's page starts with nobody
  });
});
