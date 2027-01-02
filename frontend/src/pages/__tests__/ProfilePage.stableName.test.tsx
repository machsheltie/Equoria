/**
 * The stable has its own name, edited on the player's page (Equoria-kgush, STA-06)
 *
 * Owner ruling 2026-10-28 (q250): each stable has its own name, separate from
 * the player's username, and the stable page and the player page are one page.
 * Saving a stable name must never rename the account, and a failed save must
 * say so.
 *
 * Real page + real hooks + real apiClient; MSW only at the HTTP boundary.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import ProfilePage from '../ProfilePage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const USER = {
  id: 7,
  username: 'ProfileTester',
  email: 'profile@example.com',
  role: 'user',
  money: 12345,
  xp: 250,
  level: 3,
  bio: '',
  stableName: null as string | null,
};

function stubBoundary(put: (body: Record<string, unknown>) => Response) {
  const bodies: Record<string, unknown>[] = [];
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ status: 'success', data: { user: USER } })
    ),
    http.put(`${base}/api/v1/auth/profile`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      bodies.push(body);
      return put(body);
    }),
    http.get(`${base}/api/v1/users/:id/activity`, () =>
      HttpResponse.json({ success: true, data: [] })
    )
  );
  return bodies;
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/profile']}>
        <ProfilePage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('ProfilePage — the stable name (Equoria-kgush)', () => {
  it('saves the stable name as its own field and never as the username', async () => {
    const user = userEvent.setup();
    const bodies = stubBoundary((body) =>
      HttpResponse.json({
        success: true,
        data: { user: { ...USER, stableName: body.stableName ?? null } },
      })
    );
    renderPage();

    const field = await screen.findByLabelText('Stable Name');
    expect(screen.getByTestId('profile-stable-row')).toHaveTextContent('Not yet named');
    await user.type(field, 'Moonlit Meadow');
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    expect(await screen.findByText('Moonlit Meadow', { selector: 'p' })).toBeInTheDocument();
    expect(bodies).toHaveLength(1);
    // Only the box she changed (Equoria-b2nbt). The username is not sent along: an
    // untouched box can be older than what the server holds.
    expect(bodies[0]).toEqual({ stableName: 'Moonlit Meadow' });
  });

  it('shows the failure at the form when the save is refused, and keeps what she typed', async () => {
    const user = userEvent.setup();
    stubBoundary(() =>
      HttpResponse.json({ success: false, message: 'Validation failed' }, { status: 400 })
    );
    renderPage();

    const field = await screen.findByLabelText('Stable Name');
    await user.type(field, 'Starlight Farm');
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    expect(await screen.findByText(/your profile was not saved/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Stable Name')).toHaveValue('Starlight Farm');
  });

  it('refuses a two-letter stable name before sending anything', async () => {
    const user = userEvent.setup();
    const bodies = stubBoundary(() => HttpResponse.json({ success: true, data: { user: USER } }));
    renderPage();

    const field = await screen.findByLabelText('Stable Name');
    await user.type(field, 'ab');
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    expect(await screen.findByText(/at least 3 characters/i)).toBeInTheDocument();
    expect(bodies).toHaveLength(0);
  });
});

describe('ProfilePage: how long the stable name and bio may be (Equoria-usyx5)', () => {
  const saved = () =>
    stubBoundary((body) =>
      HttpResponse.json({ success: true, data: { user: { ...USER, ...body } } })
    );

  it('takes and saves a stable name of 40 emoji, the longest the server accepts', async () => {
    const user = userEvent.setup();
    const bodies = saved();
    renderPage();
    const field = await screen.findByLabelText('Stable Name');
    await user.click(field);
    await user.paste('🐎'.repeat(41));
    expect(field).toHaveValue('🐎'.repeat(40));
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0].stableName).toBe('🐎'.repeat(40));
  });

  it('refuses a stable name of two emoji, which the server also refuses', async () => {
    const user = userEvent.setup();
    const bodies = saved();
    renderPage();
    await user.type(await screen.findByLabelText('Stable Name'), '🐎🐎');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    expect(
      await screen.findByText('Stable name must be at least 3 characters')
    ).toBeInTheDocument();
    expect(bodies).toHaveLength(0);
  });

  it('takes and saves a bio of 500 emoji and counts them as the server does', async () => {
    const user = userEvent.setup();
    const bodies = saved();
    renderPage();
    const field = await screen.findByLabelText('Bio');
    await user.type(field, "Stacey's 🐎");
    expect(screen.getByText(/\b490\b/)).toBeInTheDocument();
    await user.clear(field);
    await user.paste('🐎'.repeat(501));
    expect(field).toHaveValue('🐎'.repeat(500));
    expect(screen.getByText(/\b0\b.*remaining/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0].bio).toBe('🐎'.repeat(500));
  });
});

/**
 * Chinese, Japanese, Korean and accented letters are composed: the box holds unfinished letters
 * until the word is chosen. Chromium's own input method is driven in tests/e2e/profile-edit.spec.ts;
 * here the same events are sent in the order each browser sends them.
 */
describe('ProfilePage: a word still being composed is left alone (Equoria-usyx5)', () => {
  async function boxHolding(label: string, text: string) {
    const user = userEvent.setup();
    stubBoundary(() => HttpResponse.json({ success: true, data: { user: USER } }));
    renderPage();
    const field = await screen.findByLabelText<HTMLInputElement | HTMLTextAreaElement>(label);
    await user.click(field);
    await user.paste(text);
    expect(field).toHaveValue(text);
    return field;
  }
  const composing = (field: Element, value: string) =>
    fireEvent.input(field, { target: { value }, isComposing: true });

  it.each([
    ['Stable Name', 39, 'ma', '马'],
    ['Stable Name', 37, 'nihao', '你好'],
    ['Bio', 498, 'にほん', '日本'],
  ])('%s, %i held: the finished word fits, so it stays', async (label, held, typed, word) => {
    const before = 'a'.repeat(held);
    const field = await boxHolding(label, before);
    fireEvent.compositionStart(field);
    for (let i = 1; i <= typed.length; i += 1) {
      composing(field, before + typed.slice(0, i));
      expect(field).toHaveValue(before + typed.slice(0, i));
    }
    composing(field, before + word);
    fireEvent.compositionEnd(field, { data: word });
    expect(field).toHaveValue(before + word);
  });

  it('keeps as much of the finished word as fits, and the text after it', async () => {
    const field = await boxHolding('Stable Name', `${'a'.repeat(37)}z`);
    fireEvent.compositionStart(field);
    fireEvent.input(field, { target: { value: `${'a'.repeat(37)}你好马z` }, isComposing: true });
    field.setSelectionRange(40, 40);
    fireEvent.compositionEnd(field, { data: '你好马' });
    expect(field).toHaveValue(`${'a'.repeat(37)}你好z`);
    expect(field.selectionStart).toBe(39);
  });

  it('limits it too where the browser sends the last change after the end', async () => {
    const before = 'a'.repeat(39);
    const field = await boxHolding('Stable Name', before);
    fireEvent.compositionStart(field);
    composing(field, `${before}nihao`);
    fireEvent.compositionEnd(field, { data: '你好' });
    fireEvent.input(field, { target: { value: `${before}你好` } });
    expect(field).toHaveValue(`${before}你`);
  });
});

describe('ProfilePage: why a save was refused (Equoria-usyx5)', () => {
  async function refusedWith(message: string) {
    const user = userEvent.setup();
    stubBoundary(() => HttpResponse.json({ success: false, message }, { status: 400 }));
    renderPage();
    await user.type(await screen.findByLabelText('Bio'), 'Hello');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    return screen.findByText(/your profile was not saved/i);
  }

  it.each([
    'Bio must be 500 characters or less',
    'Username must be between 3 and 30 characters',
    'Stable name must be between 3 and 40 characters',
  ])('shows the length reason the server gave: %s', async (reason) => {
    expect(await refusedWith(reason)).toHaveTextContent(`Your profile was not saved. ${reason}.`);
  });

  it('never repeats any other server message', async () => {
    expect(await refusedWith('display must be an object of primitive values')).toHaveTextContent(
      'Your profile was not saved. Check your username, stable name and bio, then try again.'
    );
  });
});

describe('ProfilePage: a save the server never answers (Equoria-erliz)', () => {
  afterEach(() => {
    vi.useRealTimers();
    onlineManager.setOnline(true);
  });
  const unreachable = "Can't reach the stable. Check your connection and try again.";

  it('says so with no connection, keeps what was typed, and does not send it later', async () => {
    const user = userEvent.setup();
    const bodies = stubBoundary(() => HttpResponse.error());
    renderPage();
    const field = await screen.findByLabelText('Stable Name');
    await user.type(field, 'Starlight Farm');
    onlineManager.setOnline(false);
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    expect(
      await screen.findByText(`Your profile was not saved. ${unreachable}`)
    ).toBeInTheDocument();
    expect(field).toHaveValue('Starlight Farm');
    expect(screen.getByRole('button', { name: /cancel/i })).toBeEnabled();

    await act(async () => onlineManager.setOnline(true));
    expect(screen.getByLabelText('Stable Name')).toHaveValue('Starlight Farm');
    expect(bodies).toHaveLength(1);
  });

  it('stops waiting after 20 seconds and says so', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const bodies = stubBoundary(() => new Promise<never>(() => {}) as never);
    renderPage();
    const field = await screen.findByLabelText('Stable Name');
    await user.type(field, 'Starlight Farm');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    await act(() => vi.advanceTimersByTimeAsync(21_000));

    expect(
      await screen.findByText(`Your profile may not have been saved. ${unreachable}`)
    ).toBeInTheDocument();
    expect(field).toHaveValue('Starlight Farm');
    expect(screen.getByRole('button', { name: /cancel/i })).toBeEnabled();
  });
});
