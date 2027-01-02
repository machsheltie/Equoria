/**
 * Naming the stable on its own page (Equoria-erliz).
 *
 * Owner ruling 2026-12-28: "When the player clicks name your stable, it should
 * allow you to edit it right there on the page, not load to another page to do
 * it". Old contract (Equoria-7ho8q.6.4): "Name your stable" was a link to
 * /profile. New: it opens a field on the plate, and a named stable is renamed
 * in the same place.
 *
 * Real plate, real hooks and real apiClient; MSW only at the HTTP boundary.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import { useProfile } from '@/hooks/useAuth';
import { StablePlate } from '../StablePlate';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const player = {
  id: '7',
  username: 'ProfileTester',
  email: 'profile@example.com',
  bio: 'Keeper of bays',
  money: 12345,
  stableName: null as string | null,
};

const saved = (stableName: unknown) =>
  HttpResponse.json({
    success: true,
    data: { user: { id: '7', username: player.username, email: player.email, stableName } },
  });

function stubBoundary(
  stableName: string | null,
  put: (_body: Record<string, unknown>) => Response | Promise<Response> = (body) =>
    saved(body.stableName)
) {
  const bodies: Record<string, unknown>[] = [];
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ status: 'success', data: { user: { ...player, stableName } } })
    ),
    http.put(`${base}/api/v1/auth/profile`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      bodies.push(body);
      return put(body);
    })
  );
  return bodies;
}

/** The plate as the page gives it its name: from the profile read. */
function Plate() {
  const user = useProfile().data?.user;
  if (!user) return null;
  return <StablePlate stableName={user.stableName} onOpenCare={() => {}} />;
}

function renderPlate() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData(['users', 'publicProfile', player.username], { stableName: null });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Plate />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return client;
}

const nameIt = () => screen.findByRole('button', { name: 'Name your stable' });
const rename = () => screen.findByRole('button', { name: 'Rename your stable' });
const field = () => screen.getByRole('textbox', { name: 'Stable name' });
const queryField = () => screen.queryByRole('textbox', { name: 'Stable name' });
const heading = () => screen.getByRole('heading', { level: 1 });

describe('naming the stable on the plate', () => {
  it('opens a field in place with the focus in it, and no link to another page', async () => {
    const user = userEvent.setup();
    stubBoundary(null);
    renderPlate();

    await user.click(await nameIt());

    expect(field()).toHaveFocus();
    expect(field()).toHaveValue('');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(heading()).toHaveAccessibleName('My Stable');
  });

  it('Enter saves only the stable name, shows it at once and gives the focus back', async () => {
    const user = userEvent.setup();
    const bodies = stubBoundary(null);
    const client = renderPlate();

    await user.click(await nameIt());
    await user.keyboard('  Moonlit Meadow {Enter}');

    expect(await rename()).toHaveFocus();
    expect(heading()).toHaveAccessibleName('Moonlit Meadow stable');
    expect(queryField()).not.toBeInTheDocument();
    expect(bodies).toEqual([{ stableName: 'Moonlit Meadow' }]);
    // The rest of what was read about her is as it was.
    expect(client.getQueryData(['profile'])).toMatchObject({
      user: { bio: 'Keeper of bays', money: 12345, stableName: 'Moonlit Meadow' },
    });
    // Her public page reads the name again.
    expect(client.getQueryState(['users', 'publicProfile', player.username])?.isInvalidated).toBe(
      true
    );
  });

  it('the Save button saves too', async () => {
    const user = userEvent.setup();
    const bodies = stubBoundary(null);
    renderPlate();

    await user.click(await nameIt());
    await user.keyboard('Moonlit Meadow');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await rename();
    expect(bodies).toHaveLength(1);
  });

  it.each(['Escape', 'Cancel'])('%s leaves without saving', async (way) => {
    const user = userEvent.setup();
    const bodies = stubBoundary(null);
    renderPlate();

    await user.click(await nameIt());
    await user.keyboard('Moonlit');
    if (way === 'Escape') await user.keyboard('{Escape}');
    else await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(await nameIt()).toHaveFocus();
    expect(queryField()).not.toBeInTheDocument();
    expect(bodies).toEqual([]);
  });

  it('is pressed open from the keyboard', async () => {
    const user = userEvent.setup();
    stubBoundary(null);
    renderPlate();

    (await nameIt()).focus();
    await user.keyboard('{Enter}');

    expect(field()).toHaveFocus();
  });

  it('renames a named stable in the same place, the old name ready to type over', async () => {
    const user = userEvent.setup();
    const bodies = stubBoundary('Starlight Meadows');
    renderPlate();

    await user.click(await rename());
    expect(field()).toHaveValue('Starlight Meadows');
    await user.keyboard('Iron Gate Farm{Enter}');

    await waitFor(() => expect(heading()).toHaveAccessibleName('Iron Gate Farm stable'));
    expect(bodies).toEqual([{ stableName: 'Iron Gate Farm' }]);
  });

  it.each(['{Enter}', '{Backspace}{Enter}'])(
    'sends nothing for the same or an empty name (%s)',
    async (keys) => {
      const user = userEvent.setup();
      const bodies = stubBoundary('Starlight Meadows');
      renderPlate();

      await user.click(await rename());
      await user.keyboard(keys);

      expect(await rename()).toHaveFocus();
      expect(heading()).toHaveAccessibleName('Starlight Meadows stable');
      expect(bodies).toEqual([]);
    }
  );

  it('refuses a two-letter name beside the field, and keeps what was typed', async () => {
    const user = userEvent.setup();
    const bodies = stubBoundary(null);
    renderPlate();

    await user.click(await nameIt());
    await user.keyboard('ab{Enter}');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Stable name must be at least 3 characters'
    );
    expect(field()).toHaveValue('ab');
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(field()).toHaveAccessibleDescription('Stable name must be at least 3 characters');
    expect(bodies).toEqual([]);

    await user.keyboard('c');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    [400, 'Your stable name was not saved. Use 3 to 40 characters and try again.'],
    [500, /^Your stable name was not saved\. ./],
  ])('says so when the server answers %i, and keeps what was typed', async (status, words) => {
    const user = userEvent.setup();
    stubBoundary(null, () =>
      HttpResponse.json({ success: false, message: 'ValidationError: x' }, { status })
    );
    renderPlate();

    await user.click(await nameIt());
    await user.keyboard('Moonlit Meadow{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent(words);
    expect(screen.getByRole('alert')).not.toHaveTextContent('ValidationError');
    expect(field()).toHaveValue('Moonlit Meadow');
    expect(field()).toHaveFocus();
  });

  it('pressed twice saves once, and cannot be left while it is saving', async () => {
    const user = userEvent.setup();
    let answer = () => {};
    const until = new Promise<void>((resolve) => (answer = resolve));
    const bodies = stubBoundary(null, async (body) => {
      await until;
      return saved(body.stableName);
    });
    renderPlate();

    await user.click(await nameIt());
    await user.keyboard('Moonlit Meadow{Enter}{Enter}');
    await user.click(screen.getByRole('button', { name: /save|saving/i }));
    await user.keyboard('{Escape}');

    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(field()).toHaveValue('Moonlit Meadow');
    answer();
    await rename();
    expect(bodies).toHaveLength(1);
  });

  it('takes no more than forty characters', async () => {
    const user = userEvent.setup();
    const bodies = stubBoundary(null);
    renderPlate();

    await user.click(await nameIt());
    await user.keyboard(`${'Wildflower Hollow Moonlit Meadows Stable'}xyz`);
    expect(field()).toHaveValue('Wildflower Hollow Moonlit Meadows Stable');
    await user.keyboard('{Enter}');

    await rename();
    expect(bodies).toEqual([{ stableName: 'Wildflower Hollow Moonlit Meadows Stable' }]);
    expect(heading()).toHaveAttribute('data-name-length', 'veryLong');
  });

  // Equoria-usyx5: the profile page's field, and the server, count an emoji as one.
  it('takes and saves forty emoji, as the profile page does', async () => {
    const user = userEvent.setup();
    const bodies = stubBoundary(null);
    renderPlate();

    await user.click(await nameIt());
    await user.paste('🐎'.repeat(41));
    expect(field()).toHaveValue('🐎'.repeat(40));
    await user.keyboard('{Enter}');

    await rename();
    expect(bodies).toEqual([{ stableName: '🐎'.repeat(40) }]);
  });
});

describe('what is said while and after a name is saved (Equoria-b2nbt)', () => {
  const said = () => screen.getByRole('status');
  const held = () => {
    let answer = () => {};
    const until = new Promise<void>((resolve) => (answer = resolve));
    return { until, answer: () => answer() };
  };

  it('says Saving while the save is on its way, then the new name', async () => {
    const user = userEvent.setup();
    const { until, answer } = held();
    stubBoundary(null, async (body) => {
      await until;
      return saved(body.stableName);
    });
    renderPlate();

    await nameIt();
    const line = said();
    await user.click(await nameIt());
    await user.keyboard('Moonlit Meadow{Enter}');

    expect(line).toHaveTextContent('Saving…');
    expect(line).not.toHaveClass('stable-plate__spoken');
    answer();
    await rename();

    // The same line all along, or a screen reader would not hear it change.
    expect(said()).toBe(line);
    expect(line).toHaveTextContent('Saved. Your stable is named Moonlit Meadow.');
    expect(line).toHaveClass('stable-plate__spoken');
  });

  it('says nothing when the page opens, on Cancel, or for a name left as it was', async () => {
    const user = userEvent.setup();
    stubBoundary('Starlight Meadows');
    renderPlate();

    await rename();
    expect(said()).toBeEmptyDOMElement();
    await user.click(await rename());
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(said()).toBeEmptyDOMElement();
    await user.click(await rename());
    await user.keyboard('{Enter}');
    expect(said()).toBeEmptyDOMElement();
  });

  it('drops the last Saved when the field is opened again', async () => {
    const user = userEvent.setup();
    stubBoundary(null);
    renderPlate();

    await user.click(await nameIt());
    await user.keyboard('Moonlit Meadow{Enter}');
    await user.click(await rename());

    expect(said()).toBeEmptyDOMElement();
  });

  /** The server keeps `kept.name`; `late` holds back the next reading, asked before. */
  function keptName(put: (_name: string) => Response) {
    const kept = {
      name: 'Starlight Meadows',
      reads: 0,
      late: null as Promise<void> | null,
    };
    server.use(
      http.get(`${base}/api/v1/auth/profile`, async () => {
        kept.reads += 1;
        const { name, late } = kept;
        kept.late = null;
        await late;
        return HttpResponse.json({
          status: 'success',
          data: { user: { ...player, stableName: name } },
        });
      }),
      http.put(`${base}/api/v1/auth/profile`, async ({ request }) => {
        kept.name = ((await request.json()) as { stableName: string }).stableName;
        return put(kept.name);
      })
    );
    return kept;
  }

  it.each([
    ['is saved', (name: string) => saved(name)],
    ['is kept but its answer lost', () => HttpResponse.error()],
  ])('a reading begun before the name %s does not bring the old one back', async (_how, put) => {
    const user = userEvent.setup();
    const kept = keptName(put);
    const client = renderPlate();
    await user.click(await rename());

    const { until, answer } = held();
    kept.late = until;
    const oldReading = client.refetchQueries({ queryKey: ['profile'], exact: true });
    await waitFor(() => expect(kept.reads).toBe(2));

    await user.keyboard('Iron Gate Farm{Enter}');
    await waitFor(() => expect(client.isMutating()).toBe(0));
    answer();
    await act(() => oldReading);

    await waitFor(() => expect(client.isFetching()).toBe(0));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(heading()).toHaveAccessibleName('Iron Gate Farm stable');
  });

  it('drops Saved once the stable is named otherwise elsewhere', async () => {
    const user = userEvent.setup();
    const kept = keptName((name) => saved(name));
    const client = renderPlate();
    await user.click(await rename());
    await user.keyboard('Iron Gate Farm{Enter}');
    await rename();
    expect(said()).toHaveTextContent('Saved. Your stable is named Iron Gate Farm.');

    kept.name = 'Moonlit Meadow';
    await act(() => client.refetchQueries({ queryKey: ['profile'], exact: true }));

    await waitFor(() => expect(heading()).toHaveAccessibleName('Moonlit Meadow stable'));
    expect(said()).toBeEmptyDOMElement();
  });

  it('stops saying Saving when the save fails', async () => {
    const user = userEvent.setup();
    stubBoundary(null, () => HttpResponse.json({ success: false }, { status: 500 }));
    renderPlate();

    await user.click(await nameIt());
    await user.keyboard('Moonlit Meadow{Enter}');

    await screen.findByRole('alert');
    expect(said()).toBeEmptyDOMElement();
  });

  it.each([502, 504, 0])(
    'after an answer lost (%i) it may not be saved, and the old name is sent too',
    async (status) => {
      const user = userEvent.setup();
      let isUp = false;
      const bodies = stubBoundary('Starlight Meadows', (body) => {
        if (isUp) return saved(body.stableName);
        return status ? new HttpResponse('Gateway', { status }) : HttpResponse.error();
      });
      renderPlate();

      await user.click(await rename());
      await user.keyboard('Iron Gate Farm{Enter}');
      expect(await screen.findByRole('alert')).toHaveTextContent(
        /^Your stable name may not have been saved\./
      );
      await user.click(screen.getByRole('button', { name: 'Cancel' }));

      isUp = true;
      await user.click(await rename());
      await user.keyboard('{Enter}');
      await waitFor(() => expect(bodies).toHaveLength(2));
      expect(bodies[1]).toEqual({ stableName: 'Starlight Meadows' });
    }
  );
});

const unreachable = "Can't reach the stable. Check your connection and try again.";
const save = () => screen.getByRole('button', { name: 'Save' });
const cancel = () => screen.getByRole('button', { name: 'Cancel' });

describe('saving a name with no connection', () => {
  afterEach(() => onlineManager.setOnline(true));

  it('says it was not saved, keeps the text, and can be left', async () => {
    const user = userEvent.setup();
    const bodies = stubBoundary(null, () => HttpResponse.error());
    renderPlate();

    await user.click(await nameIt());
    onlineManager.setOnline(false);
    await user.keyboard('Moonlit Meadow{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      `Your stable name was not saved. ${unreachable}`
    );
    expect(field()).toHaveValue('Moonlit Meadow');
    expect(field()).not.toHaveAttribute('readonly');
    expect(save()).toBeEnabled();
    expect(cancel()).toBeEnabled();

    // The signal comes back: the save that failed does not go by itself.
    await act(async () => onlineManager.setOnline(true));
    await user.click(cancel());
    expect(await nameIt()).toHaveFocus();
    expect(bodies).toHaveLength(1);
  });

  it('saves on the next try, once the connection is back', async () => {
    const user = userEvent.setup();
    let isUp = false;
    const bodies = stubBoundary(null, (body) =>
      isUp ? saved(body.stableName) : HttpResponse.error()
    );
    renderPlate();

    await user.click(await nameIt());
    onlineManager.setOnline(false);
    await user.keyboard('Moonlit Meadow{Enter}');
    await screen.findByRole('alert');

    isUp = true;
    await act(async () => onlineManager.setOnline(true));
    await user.keyboard('{Enter}');

    expect(await rename()).toHaveFocus();
    expect(heading()).toHaveAccessibleName('Moonlit Meadow stable');
    expect(bodies).toHaveLength(2);
  });
});

describe('saving a name when the connection goes silent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    onlineManager.setOnline(true);
  });

  const pass = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
  const typist = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

  /** The server reads out the name it keeps; its answer to the first save never comes. */
  function silentFirstSave(before: string | null, keepsIt: boolean) {
    let kept = before;
    const bodies: unknown[] = [];
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({ status: 'success', data: { user: { ...player, stableName: kept } } })
      ),
      http.put(`${base}/api/v1/auth/profile`, async ({ request }) => {
        const body = (await request.json()) as { stableName: string };
        bodies.push(body);
        if (bodies.length === 1) {
          if (keepsIt) kept = body.stableName;
          return new Promise<never>(() => {});
        }
        kept = body.stableName;
        return saved(kept);
      })
    );
    return bodies;
  }

  /** Renames to a new name, hears nothing back and leaves the field. */
  async function renameUnanswered(user: ReturnType<typeof typist>, bodies: unknown[]) {
    await user.click(await rename());
    await user.keyboard('Iron Gate Farm{Enter}');
    await waitFor(() => expect(bodies).toHaveLength(1));
    await pass(21);
    await screen.findByRole('alert');
    await user.click(cancel());
  }

  it('stops waiting after 20 seconds, says so, keeps the text and saves on the next try', async () => {
    const user = typist();
    const bodies = silentFirstSave(null, false);
    renderPlate();

    await user.click(await nameIt());
    await user.keyboard('Moonlit Meadow{Enter}');
    await waitFor(() => expect(bodies).toHaveLength(1));
    await pass(15);
    expect(cancel()).toBeDisabled();
    await pass(6);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      `Your stable name may not have been saved. ${unreachable}`
    );
    expect(field()).toHaveValue('Moonlit Meadow');
    expect(field()).not.toHaveAttribute('readonly');
    expect(field()).toHaveFocus();
    expect(cancel()).toBeEnabled();

    await user.click(save());
    expect(await rename()).toHaveFocus();
    expect(heading()).toHaveAccessibleName('Moonlit Meadow stable');
    expect(bodies).toHaveLength(2);
  });

  it('does not call it "not saved" when pressed with no connection', async () => {
    const user = typist();
    const bodies = silentFirstSave(null, true);
    renderPlate();

    await user.click(await nameIt());
    // The browser may be wrong, or the signal back: the request went out all the same.
    onlineManager.setOnline(false);
    await user.keyboard('Moonlit Meadow{Enter}');
    await waitFor(() => expect(bodies).toHaveLength(1));
    await pass(21);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^Your stable name may not have been saved\./
    );
  });

  it('shows the true name at the next reading when the server did keep it', async () => {
    const user = typist();
    const bodies = silentFirstSave('Starlight Meadows', true);
    renderPlate();
    await renameUnanswered(user, bodies);

    await act(async () => {
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
    });

    await waitFor(() => expect(heading()).toHaveAccessibleName('Iron Gate Farm stable'));
  });

  it('sends the old name too, since the server may hold the new one', async () => {
    const user = typist();
    const bodies = silentFirstSave('Starlight Meadows', true);
    renderPlate();
    await renameUnanswered(user, bodies);

    // Still the old name on this page: saving it must reach the server.
    await user.click(await rename());
    await user.keyboard('{Enter}');

    await waitFor(() =>
      expect(bodies).toEqual([
        { stableName: 'Iron Gate Farm' },
        { stableName: 'Starlight Meadows' },
      ])
    );
  });
});
