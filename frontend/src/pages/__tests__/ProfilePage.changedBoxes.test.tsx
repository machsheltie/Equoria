/**
 * Save on the profile page sends only the boxes she changed (Equoria-b2nbt).
 *
 * A box she never touched can hold older text than the server does: a save from
 * the stable's plate, or from this page before she left it, may have got no
 * answer or not yet one. Sent with her change, it would go over the newer text.
 *
 * Real page + real plate + real hooks + real apiClient, one query client for
 * both; MSW only at the HTTP boundary.
 */
import { describe, expect, it } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import { useProfile } from '@/hooks/useAuth';
import { StablePlate } from '../stable/StablePlate';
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
  stableName: 'Starlight Meadows',
};

/** What becomes of the answer to one save; the server has kept the change either way. */
interface Delivery {
  until?: Promise<void>;
  lost?: boolean;
  refused?: boolean;
}

function holdBack() {
  let answer = () => {};
  const until = new Promise<void>((resolve) => (answer = resolve));
  return { until, answer: () => answer() };
}

/**
 * The server: it keeps what a save sends, and answers with what it held then. The saves
 * are delivered as `deliveries` says, in the order they arrive.
 */
function stubServer(...deliveries: Delivery[]) {
  const held = { user: { ...USER }, readsFail: false };
  const bodies: Record<string, unknown>[] = [];
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      held.readsFail
        ? HttpResponse.error()
        : HttpResponse.json({ status: 'success', data: { user: held.user } })
    ),
    http.put(`${base}/api/v1/auth/profile`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      bodies.push(body);
      const { until, lost, refused } = deliveries[bodies.length - 1] ?? {};
      if (refused) return HttpResponse.json({ success: false }, { status: 500 });
      held.user = { ...held.user, ...body };
      const { id, username, email, bio, stableName } = held.user;
      await until;
      return lost
        ? HttpResponse.error()
        : HttpResponse.json({
            success: true,
            data: { user: { id, username, email, bio, stableName } },
          });
    }),
    http.get(`${base}/api/v1/users/:id/activity`, () =>
      HttpResponse.json({ success: true, data: [] })
    )
  );
  return { held, bodies };
}

/** The plate as the stable page gives it its name: from the profile read. */
function Plate() {
  const user = useProfile().data?.user;
  if (!user) return null;
  return <StablePlate stableName={user.stableName} onOpenCare={() => {}} />;
}

type Where = 'plate' | 'profile' | 'elsewhere';

/** One browser tab: she goes from page to page, and what was read and sent stays. */
function openAt(where: Where) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const tree = (page: Where) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        {page === 'plate' && <Plate />}
        {page === 'profile' && <ProfilePage />}
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(tree(where));
  return { client, goTo: (page: Where) => view.rerender(tree(page)) };
}

const bioBox = () => screen.getByLabelText('Bio');
const nameBox = () => screen.getByLabelText('Stable Name');
const saveChanges = () => screen.getByRole('button', { name: /save changes/i });
const over = (client: QueryClient) => waitFor(() => expect(client.isMutating()).toBe(0));

async function fill(label: string, text: string) {
  const user = userEvent.setup();
  const box = await screen.findByLabelText(label);
  await user.clear(box);
  if (text) await user.type(box, text);
  return user;
}

async function saveOnThePage(label: string, text: string) {
  const user = await fill(label, text);
  await user.click(saveChanges());
}

async function renameOnThePlate(name: string) {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Rename your stable' }));
  const field = screen.getByRole('textbox', { name: 'Stable name' });
  await user.clear(field);
  await user.type(field, name);
  await user.click(screen.getByRole('button', { name: 'Save' }));
}

describe('ProfilePage: Save sends only the boxes she changed', () => {
  it('after a plate save and a re-read that both got no answer', async () => {
    const { held, bodies } = stubServer({ lost: true });
    const { client, goTo } = openAt('plate');
    await renameOnThePlate('Iron Gate Farm');
    await screen.findByText(/may not have been saved/);

    held.readsFail = true;
    goTo('profile');
    await waitFor(() => expect(client.getQueryState(['profile'])?.status).toBe('error'));
    // The old reading stands, and she does not know it is old.
    expect(nameBox()).toHaveValue('Starlight Meadows');
    held.readsFail = false;

    await saveOnThePage('Bio', 'Lover of greys');
    await over(client);

    expect(bodies[1]).toEqual({ bio: 'Lover of greys' });
    expect(held.user.stableName).toBe('Iron Gate Farm');
    expect(held.user.bio).toBe('Lover of greys');
    // The answer to her save brings the box she left alone up to date.
    await waitFor(() => expect(nameBox()).toHaveValue('Iron Gate Farm'));
  });

  it('after she left the plate while it was saving, and the answer was lost', async () => {
    const { until, answer } = holdBack();
    const { held, bodies } = stubServer({ until, lost: true });
    const { client, goTo } = openAt('plate');
    await renameOnThePlate('Iron Gate Farm');
    await waitFor(() => expect(bodies).toHaveLength(1));
    goTo('profile');
    answer();
    await over(client);

    await saveOnThePage('Bio', 'Lover of greys');
    await over(client);

    expect(bodies[1]).toEqual({ bio: 'Lover of greys' });
    expect(held.user.stableName).toBe('Iron Gate Farm');
    expect(held.user.bio).toBe('Lover of greys');
  });

  it('while the plate is still waiting for the answer to its save', async () => {
    const { until, answer } = holdBack();
    const { held, bodies } = stubServer({ until });
    const { client, goTo } = openAt('plate');
    await renameOnThePlate('Iron Gate Farm');
    await waitFor(() => expect(bodies).toHaveLength(1));
    goTo('profile');

    await saveOnThePage('Bio', 'Lover of greys');
    await waitFor(() => expect(client.isMutating()).toBe(1));
    answer();
    await over(client);

    expect(bodies[1]).toEqual({ bio: 'Lover of greys' });
    expect(held.user.stableName).toBe('Iron Gate Farm');
    expect(held.user.bio).toBe('Lover of greys');
  });

  it('after she left this page during a save and came back before the answer was lost', async () => {
    const { until, answer } = holdBack();
    const { held, bodies } = stubServer({ until, lost: true });
    const { client, goTo } = openAt('profile');
    await saveOnThePage('Bio', 'Lover of greys');
    await waitFor(() => expect(bodies).toHaveLength(1));
    goTo('elsewhere');
    goTo('profile');
    expect(bioBox()).toHaveValue('Keeper of bays');
    answer();
    await over(client);

    await saveOnThePage('Stable Name', 'Iron Gate Farm');
    await over(client);

    expect(bodies[1]).toEqual({ stableName: 'Iron Gate Farm' });
    expect(held.user.bio).toBe('Lover of greys');
    expect(held.user.stableName).toBe('Iron Gate Farm');
  });

  it('still sends a box she typed back after a save that got no answer', async () => {
    const { held, bodies } = stubServer({ lost: true });
    const { client } = openAt('profile');
    await saveOnThePage('Bio', 'Lover of greys');
    await screen.findByText(/^Your profile may not have been saved\./);

    await saveOnThePage('Bio', 'Keeper of bays');
    await over(client);

    expect(bodies[1]).toEqual({ bio: 'Keeper of bays' });
    expect(held.user.bio).toBe('Keeper of bays');
  });

  it('with nothing changed sends nothing, and takes the earlier refusal away', async () => {
    const { bodies } = stubServer({ refused: true });
    const { client } = openAt('profile');
    await saveOnThePage('Bio', 'Lover of greys');
    await screen.findByText(/^Your profile was not saved\./);

    const user = await fill('Bio', 'Keeper of bays');
    await user.click(saveChanges());

    await waitFor(() =>
      expect(screen.queryByText(/^Your profile was not saved\./)).not.toBeInTheDocument()
    );
    await over(client);
    expect(bodies).toHaveLength(1);
    expect(bioBox()).toHaveValue('Keeper of bays');
  });

  it('with only the stable name emptied sends nothing, and shows the name again', async () => {
    const { bodies } = stubServer();
    const { client } = openAt('profile');

    await saveOnThePage('Stable Name', '');
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    await over(client);

    await waitFor(() => expect(nameBox()).toHaveValue('Starlight Meadows'));
    expect(bodies).toHaveLength(0);
  });
});

describe('ProfilePage: two saves answered in the wrong order', () => {
  it('ends with what the server holds, not with the older answer', async () => {
    const { until, answer } = holdBack();
    const { bodies } = stubServer({ until });
    const { client, goTo } = openAt('plate');
    await renameOnThePlate('Iron Gate Farm');
    await waitFor(() => expect(bodies).toHaveLength(1));
    goTo('profile');
    await saveOnThePage('Bio', 'Lover of greys');
    await waitFor(() => expect(client.isMutating()).toBe(1));

    // The plate's answer comes last, and still says the old bio.
    answer();
    await over(client);

    await waitFor(() => expect(bioBox()).toHaveValue('Lover of greys'));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(bioBox()).toHaveValue('Lover of greys');
    expect(nameBox()).toHaveValue('Iron Gate Farm');
  });
});
