/**
 * A steward's keyboard on the thread page while a post is changed or taken away
 * (Equoria-r4j5y, slice 4). Real page, hooks and apiClient; MSW only at the HTTP
 * boundary. jsdom leaves the focus on a disabled button, so a busy button must also
 * not be `disabled`.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import MessageThreadPage from '../MessageThreadPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const threadUrl = `${base}/api/v1/forum/threads/7`;
const staffPosts = `${base}/api/v1/staff/forum/posts`;

const thread = {
  id: 7,
  section: 'general',
  title: 'Spring foals',
  author: { id: 'p-Starter', username: 'Starter' },
  tags: [],
  isPinned: false,
  status: 'published',
  viewCount: 3,
  replyCount: 2,
  lastActivityAt: '2026-11-18T10:00:00Z',
  createdAt: '2026-11-18T09:00:00Z',
};
const post = (id: number, username: string, content: string) => ({
  id,
  threadId: 7,
  author: { id: `p-${username}`, username },
  content,
  createdAt: '2026-11-18T09:00:00Z',
  status: 'published',
});

/** A gate the test opens, so an answer can be kept waiting. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { open: () => open(), opened };
}

/** The open thread, as the server holds it, and how it answers the next reads. */
function serve() {
  const held = {
    posts: [
      post(71, 'Starter', 'Show me your foals'),
      post(72, 'Willow', 'Mine is a bay'),
      post(73, 'Clover', 'Mine is grey'),
    ],
    read: undefined as Promise<void> | undefined,
    lost: false,
    reads: 0,
    sent: 0,
  };
  server.use(
    http.get(threadUrl, async () => {
      held.reads += 1;
      await held.read;
      return held.lost
        ? HttpResponse.json({ success: false }, { status: 500 })
        : HttpResponse.json({ thread, posts: held.posts });
    }),
    http.post(`${staffPosts}/:id/edit`, async ({ params, request }) => {
      held.sent += 1;
      const { content } = (await request.json()) as { content: string };
      held.posts = held.posts.map((p) => (p.id === Number(params.id) ? { ...p, content } : p));
      return HttpResponse.json({ id: Number(params.id), threadId: 7, content });
    }),
    http.post(`${staffPosts}/:id/remove`, ({ params }) => {
      held.sent += 1;
      held.posts = held.posts.filter((p) => p.id !== Number(params.id));
      return HttpResponse.json({ id: Number(params.id), removed: 'post' });
    })
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ id: 'p-steward', role: 'moderator' }}>
        <MemoryRouter initialEntries={['/message-board/7']}>
          <Routes>
            <Route path="/message-board/:threadId" element={<MessageThreadPage />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return { held, client };
}

type User = ReturnType<typeof userEvent.setup>;
const card = (id: number) => within(screen.getByTestId(`post-${id}`));

async function openTools(id: number, user: User) {
  await screen.findByTestId(`post-${id}`);
  await user.click(card(id).getByRole('button', { name: 'Moderate' }));
  await user.type(card(id).getByLabelText(/Reason/), 'Tidied');
}

async function press(button: HTMLElement, user: User) {
  button.focus();
  await user.keyboard('{Enter}');
}

afterEach(() => vi.useRealTimers());

describe('saving an edit', () => {
  it('rests on Moderate, and stays there once the new words are on the page', async () => {
    const user = userEvent.setup();
    serve();
    await openTools(72, user);
    await user.type(card(72).getByLabelText('Post'), ' colt');
    await press(card(72).getByRole('button', { name: 'Save edit' }), user);

    expect(await screen.findByText('Mine is a bay colt', { selector: 'p' })).toBeInTheDocument();
    const moderate = await waitFor(() => card(72).getByRole('button', { name: 'Moderate' }));
    expect(moderate).toHaveFocus();
    // An Enter still held from Save edit does not open the tools again.
    expect(fireEvent.keyDown(moderate, { key: 'Enter', repeat: true })).toBe(false);
    await user.click(moderate);
    expect(card(72).getByLabelText('Post')).toHaveValue('Mine is a bay colt');
    expect(card(72).getByLabelText(/Reason/)).toHaveValue('');
  });
});

it('closing the tools rests on Moderate', async () => {
  const user = userEvent.setup();
  serve();
  await openTools(72, user);
  await press(card(72).getByRole('button', { name: 'Close' }), user);
  expect(card(72).getByRole('button', { name: 'Moderate' })).toHaveFocus();
});

describe('words changed by someone else while the tools are open', () => {
  const changeElsewhere = async ({ held, client }: ReturnType<typeof serve>) => {
    held.posts = held.posts.map((p) => (p.id === 72 ? { ...p, content: 'Mine is a roan' } : p));
    await act(() => client.invalidateQueries({ queryKey: ['forum'] }));
    await screen.findByText('Mine is a roan', { selector: 'p' });
  };

  it('closes the tools, so the older words cannot be saved over them', async () => {
    const user = userEvent.setup();
    const page = serve();
    await openTools(72, user);
    await changeElsewhere(page);

    expect(card(72).queryByRole('button', { name: 'Save edit' })).toBeNull();
    await user.click(card(72).getByRole('button', { name: 'Moderate' }));
    expect(card(72).getByLabelText('Post')).toHaveValue('Mine is a roan');
    expect(card(72).getByLabelText(/Reason/)).toHaveValue('');
  });

  it('forgets a refusal that was about the older words', async () => {
    const user = userEvent.setup();
    const page = serve();
    server.use(http.post(`${staffPosts}/72/edit`, () => HttpResponse.json({}, { status: 403 })));
    await openTools(72, user);
    await user.click(card(72).getByRole('button', { name: 'Save edit' }));
    await card(72).findByRole('alert');
    await changeElsewhere(page);

    await user.click(card(72).getByRole('button', { name: 'Moderate' }));
    expect(card(72).queryByRole('alert')).toBeNull();
  });
});

describe('removing a post', () => {
  /** Press Remove post with the read after it kept waiting. */
  const removeAndWait = async (user: User) => {
    const { held } = serve();
    await openTools(72, user);
    const button = card(72).getByRole('button', { name: 'Remove post' });
    const read = gate();
    held.read = read.opened;
    const before = held.reads;
    await press(button, user);
    await waitFor(() => expect(held.reads).toBe(before + 1));
    return { held, button, read };
  };

  it('stays busy until the thread is read again, then rests on the post in its place', async () => {
    const user = userEvent.setup();
    const { held, button, read } = await removeAndWait(user);
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).not.toBeDisabled();
    await user.keyboard('{Enter}');
    fireEvent.click(button);
    expect(held.sent).toBe(1);

    read.open();
    await waitFor(() => expect(screen.queryByTestId('post-72')).toBeNull());
    expect(card(73).getByText('Clover')).toHaveFocus();
    expect(held.sent).toBe(1);
  });

  it('rests on the post before it when it was the last one', async () => {
    const user = userEvent.setup();
    serve();
    await openTools(73, user);
    await press(card(73).getByRole('button', { name: 'Remove post' }), user);
    await waitFor(() => expect(screen.queryByTestId('post-73')).toBeNull());
    expect(card(72).getByText('Willow')).toHaveFocus();
  });

  it('rests on the way back to the board when the thread cannot be read again', async () => {
    const user = userEvent.setup();
    const { held } = serve();
    await openTools(72, user);
    held.lost = true;
    await press(card(72).getByRole('button', { name: 'Remove post' }), user);
    expect(await screen.findByText('Could not load thread')).toBeInTheDocument();
    const back = screen.getByRole('link', { name: /Back to Message Board/ });
    expect(back).toHaveFocus();
    expect(fireEvent.keyDown(back, { key: 'Enter', repeat: true })).toBe(false);
  });

  it('takes the post away when the read never answers', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { read } = await removeAndWait(user);
    expect(screen.getByTestId('post-72')).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(screen.queryByTestId('post-72')).toBeNull();
    expect(card(73).getByText('Clover')).toHaveFocus();
    read.open();
  });

  it('leaves the keyboard alone when the steward has moved on', async () => {
    const user = userEvent.setup();
    const { read } = await removeAndWait(user);
    const reply = screen.getByTestId('reply-input');
    reply.focus();
    read.open();
    await waitFor(() => expect(screen.queryByTestId('post-72')).toBeNull());
    expect(reply).toHaveFocus();
  });
});
