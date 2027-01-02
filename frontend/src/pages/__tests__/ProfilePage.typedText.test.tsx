/**
 * What she has typed on her profile stays (Equoria-b2nbt).
 *
 * A failed or a new reading of the profile must not take the text out of the
 * boxes, and a save that got no answer is not called "not saved".
 *
 * Real page + real hooks + real apiClient; MSW only at the HTTP boundary.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import ProfilePage from '../ProfilePage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const USER = {
  id: '7',
  username: 'ProfileTester',
  email: 'profile@example.com',
  role: 'user',
  money: 12345,
  xp: 250,
  level: 3,
  bio: 'Keeper of bays',
  stableName: 'Starlight Meadows' as string | null,
};

const unreachable = "Can't reach the stable. Check your connection and try again.";

type Put = (_body: Record<string, unknown>) => Response | Promise<Response>;

/** An answer held back until `answer` is called. */
function holdBack() {
  let answer = () => {};
  const until = new Promise<void>((resolve) => (answer = resolve));
  return { until, answer: () => answer() };
}

/**
 * The server as it stands now: `held` is what a reading answers, and may be changed.
 * `late` holds back the next reading, which still answers what was there when asked.
 */
function stubBoundary(put?: Put) {
  const held = {
    user: { ...USER },
    fails: false,
    reads: 0,
    late: null as Promise<void> | null,
  };
  const bodies: Record<string, unknown>[] = [];
  server.use(
    http.get(`${base}/api/v1/auth/profile`, async () => {
      held.reads += 1;
      const { user, fails, late } = held;
      held.late = null;
      await late;
      return fails
        ? HttpResponse.json({ success: false, message: 'No' }, { status: 500 })
        : HttpResponse.json({ status: 'success', data: { user } });
    }),
    http.put(`${base}/api/v1/auth/profile`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      bodies.push(body);
      if (put) return put(body);
      held.user = { ...held.user, ...body };
      return HttpResponse.json({ success: true, data: { user: held.user } });
    }),
    http.get(`${base}/api/v1/users/:id/activity`, () =>
      HttpResponse.json({ success: true, data: [] })
    )
  );
  return { held, bodies };
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/profile']}>
        <ProfilePage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return client;
}

const readAgain = (client: QueryClient) =>
  act(() => client.refetchQueries({ queryKey: ['profile'], exact: true }));
const bioBox = () => screen.getByLabelText('Bio');
const nameBox = () => screen.getByLabelText('Stable Name');
const save = () => screen.getByRole('button', { name: /save changes/i });
const balance = () => screen.getByTestId('profile-balance-row');

async function typeBio(text: string) {
  const user = userEvent.setup();
  const box = await screen.findByLabelText('Bio');
  await user.clear(box);
  await user.type(box, text);
  return user;
}

afterEach(() => onlineManager.setOnline(true));

describe('ProfilePage: another reading of the profile', () => {
  it('keeps the form and the typed text when the reading fails', async () => {
    const { held } = stubBoundary();
    const client = renderPage();
    await typeBio('Lover of greys');

    held.fails = true;
    await readAgain(client);
    expect(client.getQueryState(['profile'])?.status).toBe('error');

    // The page is told on a timer.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(screen.queryByText('Could not load profile')).not.toBeInTheDocument();
    expect(bioBox()).toHaveValue('Lover of greys');
  });

  it('shows the error card when there is no profile at all', async () => {
    const { held } = stubBoundary();
    held.fails = true;
    renderPage();

    expect(await screen.findByText('Could not load profile')).toBeInTheDocument();
    expect(screen.queryByLabelText('Bio')).not.toBeInTheDocument();
  });

  it('keeps the typed box and brings the others up to date', async () => {
    const { held } = stubBoundary();
    const client = renderPage();
    await typeBio('Lover of greys');

    held.user = { ...held.user, money: 20000, bio: 'Elsewhere', stableName: 'Iron Gate Farm' };
    await readAgain(client);

    await waitFor(() => expect(balance()).toHaveTextContent('20,000'));
    expect(bioBox()).toHaveValue('Lover of greys');
    expect(nameBox()).toHaveValue('Iron Gate Farm');
    expect(screen.getByLabelText('Display Name')).toHaveValue('ProfileTester');
  });

  it('follows the server again for a box she put back as it was', async () => {
    const { held } = stubBoundary();
    const client = renderPage();
    await typeBio('Keeper of bays');

    held.user = { ...held.user, bio: 'Elsewhere' };
    await readAgain(client);

    await waitFor(() => expect(bioBox()).toHaveValue('Elsewhere'));
  });

  it('shows what was saved, and follows the server afterwards', async () => {
    const { held } = stubBoundary((body) => {
      held.user = { ...held.user, ...body };
      return HttpResponse.json({ success: true, data: { user: held.user } });
    });
    const client = renderPage();
    const user = userEvent.setup();
    const box = await screen.findByLabelText('Stable Name');
    await user.clear(box);
    await user.type(box, '  Moonlit Meadow ');
    await user.click(save());

    // The server's own form of the name, without the spaces she typed round it.
    await waitFor(() => expect(nameBox()).toHaveValue('Moonlit Meadow'));

    held.user = { ...held.user, stableName: 'Iron Gate Farm' };
    await readAgain(client);
    await waitFor(() => expect(nameBox()).toHaveValue('Iron Gate Farm'));
  });

  it('keeps what she typed while the save was on its way', async () => {
    let answer = () => {};
    const until = new Promise<void>((resolve) => (answer = resolve));
    const { held, bodies } = stubBoundary(async (body) => {
      await until;
      held.user = { ...held.user, ...body };
      return HttpResponse.json({ success: true, data: { user: held.user } });
    });
    renderPage();
    const user = await typeBio('Lover of greys');
    await user.click(save());
    await waitFor(() => expect(bodies).toHaveLength(1));
    await user.type(bioBox(), ' and roans');
    answer();

    await waitFor(() => expect(save()).not.toHaveAttribute('aria-busy', 'true'));
    expect(bioBox()).toHaveValue('Lover of greys and roans');
  });

  it('Cancel goes back to what the server last said', async () => {
    const { held } = stubBoundary();
    const client = renderPage();
    const user = await typeBio('Lover of greys');
    held.user = { ...held.user, bio: 'Elsewhere' };
    await readAgain(client);

    await user.click(screen.getByRole('button', { name: /cancel/i }));

    expect(bioBox()).toHaveValue('Elsewhere');
  });

  it('never carries one player’s typed text into another’s boxes', async () => {
    const { held } = stubBoundary();
    const client = renderPage();
    await typeBio('Lover of greys');

    held.user = { ...held.user, id: '8', username: 'OtherPlayer', bio: 'Hers' };
    await readAgain(client);

    await waitFor(() => expect(bioBox()).toHaveValue('Hers'));
    expect(screen.getByLabelText('Display Name')).toHaveValue('OtherPlayer');
  });

  it('keeps text typed back to the old wording while another was being saved', async () => {
    const { until, answer } = holdBack();
    const { held, bodies } = stubBoundary(async (body) => {
      await until;
      held.user = { ...held.user, ...body };
      return HttpResponse.json({ success: true, data: { user: held.user } });
    });
    const client = renderPage();
    const user = await typeBio('Lover of greys');
    await user.click(save());
    await waitFor(() => expect(bodies).toHaveLength(1));
    await typeBio('Keeper of bays');
    answer();

    await waitFor(() => expect(client.isMutating()).toBe(0));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(bioBox()).toHaveValue('Keeper of bays');
  });

  it('keeps text typed back after a save that lost its answer but was kept', async () => {
    const { held } = stubBoundary((body) => {
      held.user = { ...held.user, ...body };
      return HttpResponse.error();
    });
    const client = renderPage();
    const user = await typeBio('Lover of greys');
    await user.click(save());
    await screen.findByText(/^Your profile may not have been saved\./);

    onlineManager.setOnline(false);
    await typeBio('Keeper of bays');
    held.user = { ...held.user, money: 20000 };
    await act(async () => onlineManager.setOnline(true));
    await readAgain(client);

    await waitFor(() => expect(balance()).toHaveTextContent('20,000'));
    expect(bioBox()).toHaveValue('Keeper of bays');
  });

  it('is not put back by a reading begun before the save and answered after it', async () => {
    const put = (body: Record<string, unknown>) => {
      held.user = { ...held.user, ...body, money: 20000 };
      // As the server does: the answer to a save does not say the balance.
      const { id, username, email, bio, stableName } = held.user;
      return HttpResponse.json({
        success: true,
        data: { user: { id, username, email, bio, stableName } },
      });
    };
    const { held } = stubBoundary(put);
    const client = renderPage();
    const user = await typeBio('Lover of greys');

    const { until, answer } = holdBack();
    held.late = until;
    const oldReading = client.refetchQueries({ queryKey: ['profile'], exact: true });
    await waitFor(() => expect(held.reads).toBe(2));

    await user.click(save());
    await waitFor(() => expect(client.isMutating()).toBe(0));
    answer();
    await act(() => oldReading);

    // Only a reading asked for after the save knows the new balance.
    await waitFor(() => expect(balance()).toHaveTextContent('20,000'));
    expect(bioBox()).toHaveValue('Lover of greys');
  });

  it('keeps the typed text when the signal returns after a failed save', async () => {
    const { held } = stubBoundary(() => HttpResponse.error());
    renderPage();
    const user = await typeBio('Lover of greys');
    onlineManager.setOnline(false);
    await user.click(save());
    await screen.findByText(`Your profile was not saved. ${unreachable}`);

    held.user = { ...held.user, money: 20000 };
    await act(async () => onlineManager.setOnline(true));

    await waitFor(() => expect(balance()).toHaveTextContent('20,000'));
    expect(bioBox()).toHaveValue('Lover of greys');
  });
});

describe('ProfilePage: how a save with no answer is told', () => {
  it.each([
    ['the signal is lost on the way', () => HttpResponse.error()],
    ['a gateway gives up with 502', () => new HttpResponse('Bad gateway', { status: 502 })],
    ['a gateway gives up with 504', () => new HttpResponse('Timed out', { status: 504 })],
  ])('says it may not have been saved when %s', async (_how, put) => {
    stubBoundary(put);
    const client = renderPage();
    const user = await typeBio('Lover of greys');
    await user.click(save());

    expect(await screen.findByText(/^Your profile may not have been saved\./)).toBeInTheDocument();
    expect(bioBox()).toHaveValue('Lover of greys');
    // What was read before is no longer sure.
    expect(client.getQueryState(['profile'])?.isInvalidated).toBe(true);
  });

  it.each([502, 504])(
    'does not call it "not saved" for a %i, even pressed with no connection',
    async (status) => {
      stubBoundary(() => new HttpResponse('Gateway', { status }));
      renderPage();
      const user = await typeBio('Lover of greys');
      // The browser may be wrong, or the signal back: the request went out all the same.
      onlineManager.setOnline(false);
      await user.click(save());

      expect(
        await screen.findByText(/^Your profile may not have been saved\./)
      ).toBeInTheDocument();
    }
  );

  it('says it was not saved when the server answers that it failed', async () => {
    stubBoundary(() => HttpResponse.json({ success: false }, { status: 500 }));
    renderPage();
    const user = await typeBio('Lover of greys');
    await user.click(save());

    expect(await screen.findByText(/^Your profile was not saved\./)).toBeInTheDocument();
  });
});
