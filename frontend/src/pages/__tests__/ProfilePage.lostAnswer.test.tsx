/**
 * After a save that got no answer, the profile page does not stay behind the server
 * (Equoria-8hdvd).
 *
 * Real page + real plate + real hooks + real apiClient; MSW only at the HTTP boundary.
 */
import { StrictMode } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import { useProfile } from '@/hooks/useAuth';
import ProfilePage from '../ProfilePage';
import { StablePlate } from '../stable/StablePlate';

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

/**
 * The server keeps what a save sends, and the answer is lost on the way back. `elsewhere`
 * is what else has changed on it by then. `readsFail` fails every reading asked for. The
 * answer to a save waits for `saveWaits`, that to the next reading for `lateRead`.
 */
function stubServer(elsewhere: Partial<typeof USER> = {}) {
  const held = {
    user: { ...USER },
    readsFail: false,
    reads: 0,
    saveWaits: null as Promise<void> | null,
    lateRead: null as Promise<void> | null,
  };
  const bodies: Record<string, unknown>[] = [];
  server.use(
    http.get(`${base}/api/v1/auth/profile`, async () => {
      held.reads += 1;
      const { user, lateRead } = held;
      held.lateRead = null;
      await lateRead;
      return held.readsFail
        ? HttpResponse.json({ success: false }, { status: 500 })
        : HttpResponse.json({ status: 'success', data: { user } });
    }),
    http.put(`${base}/api/v1/auth/profile`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      bodies.push(body);
      held.user = { ...held.user, ...body, ...elsewhere };
      await held.saveWaits;
      return HttpResponse.error();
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

const newClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

function renderPage({ withPlate = false } = {}) {
  const client = newClient();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/profile']}>
        {withPlate && <Plate />}
        <ProfilePage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return client;
}

const stableRow = () => screen.getByTestId('profile-stable-row');
const bioBox = () => screen.getByLabelText('Bio');
const saveChanges = () => screen.getByRole('button', { name: /save changes/i });
const notSure = () => screen.findByText(/^Your profile may not have been saved\./);
const settled = (client: QueryClient) => waitFor(() => expect(client.isFetching()).toBe(0));

type Shown = { plate?: boolean; pages?: number };

/** What is on the screen, with one cache kept as it changes. Strict mode mounts twice. */
function openAt(first: Shown) {
  const client = newClient();
  const tree = ({ plate = false, pages = 0 }: Shown) => (
    <StrictMode>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/profile']}>
          {plate && <Plate />}
          {Array.from({ length: pages }, (_, page) => (
            <ProfilePage key={page} />
          ))}
        </MemoryRouter>
      </QueryClientProvider>
    </StrictMode>
  );
  const view = render(tree(first));
  return { client, goTo: (next: Shown) => view.rerender(tree(next)) };
}

function holdBack() {
  let answer = () => {};
  const until = new Promise<void>((resolve) => (answer = resolve));
  return { until, answer: () => answer() };
}

const saveIsOver = async (client: QueryClient) => {
  await waitFor(() => expect(client.isMutating()).toBe(0));
  await settled(client);
};

async function sendBio(text: string) {
  const user = userEvent.setup();
  const box = await screen.findByLabelText('Bio');
  await user.clear(box);
  await user.type(box, text);
  await user.click(saveChanges());
}

async function renameOnPlate(name: string) {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Rename your stable' }));
  const field = screen.getByRole('textbox', { name: 'Stable name' });
  await user.clear(field);
  await user.type(field, name);
  await user.click(screen.getByRole('button', { name: 'Save' }));
}

async function saveBio(text: string) {
  const user = userEvent.setup();
  const box = await screen.findByLabelText('Bio');
  await user.clear(box);
  await user.type(box, text);
  await user.click(saveChanges());
  await notSure();
  return user;
}

describe('ProfilePage: after a save with no answer', () => {
  it('reads the profile again at once on the open page, and the typed text stays', async () => {
    const { bodies } = stubServer({ stableName: 'Iron Gate Farm' });
    const client = renderPage();

    await saveBio('Lover of greys');

    await waitFor(() => expect(stableRow()).toHaveTextContent('Iron Gate Farm'));
    expect(bioBox()).toHaveValue('Lover of greys');
    expect(bodies).toHaveLength(1);
    // The save may still land after that reading, so the profile is not yet sure.
    await settled(client);
    expect(client.getQueryState(['profile'])?.isInvalidated).toBe(true);
  });

  it('Cancel reads it again when that reading failed', async () => {
    const { held } = stubServer({ stableName: 'Iron Gate Farm' });
    const client = renderPage();
    await screen.findByLabelText('Bio');
    const user = userEvent.setup();
    await user.clear(bioBox());
    await user.type(bioBox(), 'Lover of greys');
    held.readsFail = true;
    await user.click(saveChanges());
    await notSure();
    await settled(client);
    // A failed reading keeps what was on show.
    expect(stableRow()).toHaveTextContent('Starlight Meadows');

    held.readsFail = false;
    await user.click(screen.getByRole('button', { name: /cancel/i }));

    await waitFor(() => expect(bioBox()).toHaveValue('Lover of greys'));
    expect(stableRow()).toHaveTextContent('Iron Gate Farm');
  });

  it('Save with nothing changed, after Cancel, reads it again and sends nothing', async () => {
    const { held, bodies } = stubServer({ stableName: 'Iron Gate Farm' });
    const client = renderPage();
    await screen.findByLabelText('Bio');
    const user = userEvent.setup();
    await user.clear(bioBox());
    await user.type(bioBox(), 'Lover of greys');
    held.readsFail = true;
    await user.click(saveChanges());
    await notSure();
    await settled(client);
    await user.click(screen.getByRole('button', { name: /cancel/i }));
    await settled(client);
    expect(stableRow()).toHaveTextContent('Starlight Meadows');

    held.readsFail = false;
    await user.click(saveChanges());

    await waitFor(() => expect(stableRow()).toHaveTextContent('Iron Gate Farm'));
    expect(bioBox()).toHaveValue('Lover of greys');
    expect(bodies).toHaveLength(1);
  });

  // The app never shows the plate beside this page, and the plate alone reads nothing after
  // a lost save. This only guards the plate's open field against the page's reading.
  it('leaves the text typed in the open plate when it reads again', async () => {
    stubServer({ stableName: 'Iron Gate Farm' });
    renderPage({ withPlate: true });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Rename your stable' }));
    const field = screen.getByRole('textbox', { name: 'Stable name' });
    await user.clear(field);
    await user.type(field, 'Moonlit Mea');

    await saveBio('Lover of greys');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Iron Gate Farm stable' })
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Stable name' })).toHaveValue('Moonlit Mea');
  });

  it('reads it on the page she left and opened again before the answer was lost', async () => {
    const { held, bodies } = stubServer();
    const save = holdBack();
    held.saveWaits = save.until;
    const { client, goTo } = openAt({ pages: 1 });
    await sendBio('Lover of greys');
    await waitFor(() => expect(bodies).toHaveLength(1));
    goTo({});
    goTo({ pages: 1 });
    expect(bioBox()).toHaveValue('Keeper of bays');

    save.answer();
    await saveIsOver(client);

    await waitFor(() => expect(bioBox()).toHaveValue('Lover of greys'));
  });

  it('reads it on the page opened while the plate was saving', async () => {
    const { held, bodies } = stubServer();
    const save = holdBack();
    held.saveWaits = save.until;
    const { client, goTo } = openAt({ plate: true });
    await renameOnPlate('Iron Gate Farm');
    await waitFor(() => expect(bodies).toHaveLength(1));
    goTo({ pages: 1 });
    expect(screen.getByLabelText('Stable Name')).toHaveValue('Starlight Meadows');

    save.answer();
    await saveIsOver(client);

    await waitFor(() => expect(screen.getByLabelText('Stable Name')).toHaveValue('Iron Gate Farm'));
  });

  // The plate stands in for a save sent from anywhere while profile pages are or were open.
  it.each([
    { when: 'one of two pages is still open', left: 1, more: 1 },
    { when: 'every page has been left', left: 0, more: 0 },
  ])('when $when, a lost save asks for $more reading(s)', async ({ left, more }) => {
    const { held, bodies } = stubServer();
    const { client, goTo } = openAt({ plate: true, pages: 2 });
    await screen.findByRole('button', { name: 'Rename your stable' });
    goTo({ plate: true, pages: left });
    await settled(client);
    const before = held.reads;

    await renameOnPlate('Iron Gate Farm');
    await waitFor(() => expect(bodies).toHaveLength(1));
    await saveIsOver(client);

    expect(held.reads - before).toBe(more);
  });

  it('asks for one reading when another was under way as the save was lost', async () => {
    const { held, bodies } = stubServer();
    const save = holdBack();
    held.saveWaits = save.until;
    const { client } = openAt({ pages: 1 });
    await sendBio('Lover of greys');
    await waitFor(() => expect(bodies).toHaveLength(1));
    const read = holdBack();
    held.lateRead = read.until;
    const before = held.reads;
    void client.refetchQueries({ queryKey: ['profile'], exact: true });
    await waitFor(() => expect(held.reads).toBe(before + 1));

    save.answer();
    await saveIsOver(client);
    read.answer();

    // The one that is dropped, and the one that takes its place.
    expect(held.reads).toBe(before + 2);
  });
});
