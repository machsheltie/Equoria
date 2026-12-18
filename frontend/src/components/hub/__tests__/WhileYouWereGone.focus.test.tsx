/**
 * WhileYouWereGone — holds keyboard focus like a real dialog (Equoria-2no8y).
 * Focus moves in on open, Tab and Shift+Tab stay inside, Escape closes and
 * focus returns to the element that had it before. Real jsdom focus.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, MockAuthProvider, defaultMockUser } from '@/test/utils';
import { server } from '@/test/msw/server';
import { WhileYouWereGone } from '../WhileYouWereGone';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const scopedKey = `equoria-last-visit:${defaultMockUser.id}`;
const fiveHoursAgo = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();

function Harness() {
  const [shown, setShown] = React.useState(false);
  const queryClient = React.useMemo(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
    []
  );
  return (
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider>
        <BrowserRouter>
          <button onClick={() => setShown(true)}>open recap</button>
          <button>another control</button>
          {shown && <WhileYouWereGone />}
        </BrowserRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('WhileYouWereGone — focus like a dialog', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(scopedKey, fiveHoursAgo);
    server.use(
      http.get(`${base}/api/v1/while-you-were-gone`, () =>
        HttpResponse.json({
          success: true,
          data: {
            items: [
              {
                type: 'message',
                priority: 1,
                title: 'A note arrived',
                description: 'Hello',
                timestamp: fiveHoursAgo,
                actionUrl: '/messages',
              },
            ],
            since: fiveHoursAgo,
            hasMore: false,
          },
        })
      )
    );
  });
  afterEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  it('is a modal dialog with an accessible name', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('open recap'));
    const dialog = await screen.findByRole('dialog', { name: 'While you were away' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
  });

  it('moves focus inside on open', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('open recap'));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
  });

  it('keeps Tab and Shift+Tab inside', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('open recap'));
    const dialog = await screen.findByRole('dialog');
    await screen.findByText('A note arrived');
    const okay = screen.getByRole('button', { name: 'Okay' });
    okay.focus();
    await user.tab(); // past the last control: wraps to the first, still inside
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(okay);
    await user.tab({ shift: true }); // back before the first: wraps to the last
    expect(document.activeElement).toBe(okay);
  });

  it('Escape closes it and returns focus to where it was', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByText('open recap');
    await user.click(opener);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });
});
