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
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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
    [400, 'Your stable name was not saved. Use 3 to 40 letters and try again.'],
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

  it('takes no more than forty letters', async () => {
    const user = userEvent.setup();
    const bodies = stubBoundary(null);
    renderPlate();

    await user.click(await nameIt());
    await user.keyboard(`${'Wildflower Hollow Moonlit Meadows Stable'}xyz{Enter}`);

    await rename();
    expect(bodies).toEqual([{ stableName: 'Wildflower Hollow Moonlit Meadows Stable' }]);
    expect(heading().closest('.stable-plate__title')).not.toBeNull();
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
