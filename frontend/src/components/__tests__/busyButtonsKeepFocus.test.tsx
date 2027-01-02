/**
 * A busy button keeps the keyboard's place and still refuses a second press
 * (Equoria-r4j5y, slice 4). Real components, hooks and apiClient; MSW only at
 * the HTTP boundary. jsdom leaves the focus on a disabled button, so each case
 * also requires that the busy button is not `disabled`.
 */
import { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { AuthProvider } from '@/contexts/AuthContext';
import { WeeklyRewardClaim } from '@/components/competition/WeeklyRewardClaim';
import CreateShowDialog from '@/components/competition/CreateShowDialog';
import { NominateHallOfFameButton } from '@/components/horse/NominateHallOfFameButton';
import { PostStewardTools } from '@/components/forum/PostStewardTools';
import BankPage from '@/pages/BankPage';
import NeedHelpPage from '@/pages/NeedHelpPage';
import AllocateStatsPage from '@/pages/horses/AllocateStatsPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const api = (path: string) => `${base}/api/v1/${path}`;
const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const refused = () => HttpResponse.json({ success: false, message: 'x' }, { status: 500 });

/** A POST that is kept waiting until the test answers it, and counts what was sent. */
function held(path: string, answer: () => Response) {
  const line = { sent: 0, release: () => {} };
  const released = new Promise<void>((resolve) => (line.release = resolve));
  server.use(
    http.post(api(path), async () => {
      line.sent += 1;
      await released;
      return answer();
    })
  );
  return line;
}

function show(ui: React.ReactElement, Auth: React.ElementType = MockAuthProvider, at = '/') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <Auth>
        <MemoryRouter initialEntries={[at]}>{ui}</MemoryRouter>
      </Auth>
    </QueryClientProvider>
  );
}

/** Press by keyboard, then try again while it is busy. */
async function pressAndInsist(button: HTMLElement, line: { sent: number }) {
  const user = userEvent.setup();
  button.focus();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(line.sent).toBe(1));
  expect(button).toHaveAttribute('aria-busy', 'true');
  expect(button).not.toBeDisabled();
  expect(button).toHaveFocus();
  await user.keyboard('{Enter}');
  await user.keyboard(' ');
  fireEvent.click(button);
  expect(line.sent).toBe(1);
  // A held Enter must not press it again once the answer is back.
  expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false);
}

const staysAfterRefusal = async (button: HTMLElement) => {
  await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
  expect(button).toHaveFocus();
};

describe('the Vault', () => {
  const open = async () => {
    server.use(
      http.get(api('auth/profile'), () =>
        ok({ user: { id: '42', username: 'T', role: 'user', money: 100 } })
      ),
      http.get(api('bank/claim-status'), () =>
        ok({ canClaim: true, nextClaimDate: null, rewardAmount: 500 })
      )
    );
    show(<BankPage />, AuthProvider);
    return screen.findByRole('button', { name: 'Collect 500 EQ' });
  };

  it('keeps the keyboard while collecting, then rests on the pay line', async () => {
    const line = held('bank/claim', () =>
      ok({
        amount: 500,
        newBalance: 600,
        nextClaimDate: new Date(Date.now() + 3_600_000).toISOString(),
      })
    );
    const button = await open();
    await pressAndInsist(button, line);
    line.release();
    await waitFor(() => expect(screen.getByText(/come back next week/i)).toHaveFocus());
    expect(button).toBeDisabled();
  });

  it('keeps the keyboard on the button after a refusal', async () => {
    const line = held('bank/claim', refused);
    const button = await open();
    await pressAndInsist(button, line);
    line.release();
    await staysAfterRefusal(button);
  });

  it('rests on the pay line when the pay status cannot be read either', async () => {
    const line = held('bank/claim', refused);
    const button = await open();
    await pressAndInsist(button, line);
    server.use(http.get(api('bank/claim-status'), refused));
    line.release();
    await screen.findByRole('button', { name: 'Try again' });
    await waitFor(() => expect(button).toBeDisabled());
    expect(screen.getByText('We couldn’t check your pay.')).toHaveFocus();
  });

  it('stays busy after a refusal until the pay status is read again', async () => {
    const line = held('bank/claim', refused);
    const button = await open();
    await pressAndInsist(button, line);
    let answer = () => {};
    const read = new Promise<void>((resolve) => (answer = resolve));
    server.use(
      http.get(api('bank/claim-status'), async () => {
        await read;
        return ok({ canClaim: true, nextClaimDate: null, rewardAmount: 500 });
      })
    );
    line.release();
    await screen.findByRole('alert');
    expect(button).toHaveAttribute('aria-busy', 'true');
    answer();
    await staysAfterRefusal(button);
  });
});

describe('the weekly reward', () => {
  const reward = (week: { claimed?: boolean; claimOpen?: boolean } = {}) => (
    <WeeklyRewardClaim
      weekKey="2026-12-27"
      reward={{ name: 'Snowflake Saddle Pad', description: 'A pad.' } as never}
      claimed={false}
      claimOpen
      earned
      tasksToGo={0}
      {...week}
    />
  );
  /** The reward; `next` is the week as the page's next read has it. */
  function ReadAgain({ next }: { next: object }) {
    const [week, setWeek] = useState({});
    return (
      <>
        {reward(week)}
        <input aria-label="Elsewhere" />
        <button type="button" data-testid="read-again" onClick={() => setWeek(next)} />
      </>
    );
  }
  const readAgain = () => fireEvent.click(screen.getByTestId('read-again'));
  const refuse = async (next: object) => {
    const line = held('weekly-tasks/claim', refused);
    show(<ReadAgain next={next} />);
    const button = screen.getByRole('button', { name: 'Claim Snowflake Saddle Pad' });
    await pressAndInsist(button, line);
    line.release();
    await staysAfterRefusal(button);
  };

  it('rests on the link when the next read says it was claimed already', async () => {
    await refuse({ claimed: true });
    readAgain();
    expect(screen.getByRole('link', { name: 'See it in your inventory' })).toHaveFocus();
  });

  it('rests on the line that says so when the next read says the time has passed', async () => {
    await refuse({ claimOpen: false });
    readAgain();
    expect(screen.getByText('The time to claim this reward has passed.')).toHaveFocus();
  });

  it('does not pull the keyboard back when the player has moved on', async () => {
    const line = held('weekly-tasks/claim', () => ok({ alreadyClaimed: false }));
    show(<ReadAgain next={{}} />);
    await pressAndInsist(screen.getByRole('button', { name: /^Claim/ }), line);
    screen.getByLabelText('Elsewhere').focus();
    line.release();
    await screen.findByRole('link', { name: 'See it in your inventory' });
    expect(screen.getByLabelText('Elsewhere')).toHaveFocus();
  });

  it('keeps the keyboard while claiming and after a refusal', async () => {
    const line = held('weekly-tasks/claim', refused);
    show(reward());
    const button = screen.getByRole('button', { name: 'Claim Snowflake Saddle Pad' });
    await pressAndInsist(button, line);
    line.release();
    await staysAfterRefusal(button);
  });
});

describe('a message to the stewards', () => {
  const open = async () => {
    server.use(
      http.get(api('help/staff'), () =>
        ok({ owner: [{ id: 'o1', username: 'Stacey', online: true }], admin: [], moderator: [] })
      )
    );
    const user = userEvent.setup();
    show(<NeedHelpPage />);
    await user.click(await screen.findByRole('button', { name: 'Message Stacey' }));
    await user.type(screen.getByRole('textbox'), 'My horse is stuck.');
    return screen.getByRole('button', { name: 'Send message' });
  };

  it('keeps the keyboard while sending, then rests on the line that says it went', async () => {
    const line = held('messages', () => ok({ id: 1 }));
    const button = await open();
    await pressAndInsist(button, line);
    line.release();
    await waitFor(() => expect(screen.getByText(/your message has gone/i)).toHaveFocus());
  });

  it('keeps the keyboard on the button after a refusal', async () => {
    const line = held('messages', refused);
    const button = await open();
    await pressAndInsist(button, line);
    line.release();
    await staysAfterRefusal(button);
  });
});

describe('the Hall of Fame nomination', () => {
  it('keeps the keyboard while nominating, then rests on what replaced it', async () => {
    let nominated = false;
    server.use(
      http.get(api('hall-of-fame/horses/44'), () =>
        ok({ canNominate: !nominated, nominated, inducted: false })
      )
    );
    const line = held('hall-of-fame/nominations', () => {
      nominated = true;
      return ok({ id: 1, horseId: 44 });
    });
    show(<NominateHallOfFameButton horseId={44} horseName="Old Lantern" ageYears={22} />);
    const button = await screen.findByRole('button', { name: /nominate/i });
    await pressAndInsist(button, line);
    line.release();
    await waitFor(() => expect(screen.getByText(/has been nominated/)).toHaveFocus());
  });
});

describe('allocating a stat point', () => {
  const spent = () => ok({ statName: 'precision', newStatValue: 11, remainingStatPoints: 0 });
  /** One press, with `ready` points before it; `answer` and `readAgain` are what follows. */
  const spend = async (
    ready: number,
    answer = spent,
    readAgain?: () => Promise<Response | void>
  ) => {
    let points = ready;
    server.use(
      http.get(api('horses/7/xp'), async () => {
        const instead = points < ready ? await readAgain?.() : undefined;
        if (instead) return instead;
        return ok({
          horseId: 7,
          horseName: 'Moonflower',
          currentXP: 0,
          availableStatPoints: points,
          nextStatPointAt: 1000,
          xpToNextStatPoint: 1000,
          pointsPerStatPoint: 1000,
        });
      })
    );
    const line = held('horses/7/allocate-stat', () => {
      points -= 1;
      return answer();
    });
    show(
      <Routes>
        <Route path="/horses/:id/allocate-stats" element={<AllocateStatsPage />} />
      </Routes>,
      MockAuthProvider,
      '/horses/7/allocate-stats'
    );
    const button = await screen.findByRole('button', { name: 'Allocate' });
    await pressAndInsist(button, line);
    line.release();
    return { button, line };
  };

  it('keeps the keyboard on the button while another point is ready', async () => {
    const { button } = await spend(2);
    await screen.findByText(/is now 11/);
    await staysAfterRefusal(button);
  });

  it('rests on the line that says what changed when the last point is spent', async () => {
    await spend(1);
    await waitFor(() => expect(screen.getByText(/is now 11/)).toHaveFocus());
  });

  it('stays busy until the points are read again, so the last point is sent once', async () => {
    let arrive = () => {};
    const read = new Promise<void>((resolve) => (arrive = resolve));
    const asked = vi.fn();
    const { button, line } = await spend(1, spent, () => {
      asked();
      return read;
    });
    await waitFor(() => expect(asked).toHaveBeenCalled());
    await act(async () => undefined);
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.setup().keyboard('{Enter}');
    fireEvent.click(button);
    arrive();
    await waitFor(() => expect(screen.getByText(/is now 11/)).toHaveFocus());
    expect(line.sent).toBe(1);
  });

  it('counts the point as spent when the read never answers', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const asked = vi.fn();
      let arrive = () => {};
      const read = new Promise<void>((resolve) => (arrive = resolve));
      await spend(1, spent, () => {
        asked();
        return read;
      });
      await waitFor(() => expect(asked).toHaveBeenCalled());
      await act(() => vi.advanceTimersByTimeAsync(20_000));
      expect(await screen.findByText(/is now 11/)).toHaveFocus();
      expect(screen.queryByRole('button', { name: 'Allocate' })).toBeNull();
      arrive();
    } finally {
      vi.useRealTimers();
    }
  });

  it('rests on the refusal when an out-of-date page had no point left', async () => {
    await spend(1, () => HttpResponse.json({ success: false, message: 'x' }, { status: 400 }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Allocate' })).toBeNull());
    expect(document.body).not.toHaveFocus();
    expect(document.activeElement).toBe(screen.getByRole('alert').parentElement);
  });

  it('rests on Try Again when the points cannot be read again', async () => {
    await spend(1, spent, async () => refused());
    const retry = await screen.findByRole('button', { name: 'Try Again' });
    expect(retry).toHaveFocus();
    expect(fireEvent.keyDown(retry, { key: 'Enter', repeat: true })).toBe(false);
  });
});

describe('moderating a post', () => {
  const open = async () => {
    const user = userEvent.setup();
    show(<PostStewardTools postId={71} content="Show me your foals" isFirst={false} />);
    await user.click(screen.getByRole('button', { name: 'Moderate' }));
    await user.type(screen.getByLabelText(/Reason/), 'Tidied');
  };

  it('Save edit keeps the keyboard, then rests on Moderate', async () => {
    const line = held('staff/forum/posts/71/edit', () =>
      ok({ id: 71, threadId: 7, content: 'Show me your foals' })
    );
    await open();
    await pressAndInsist(screen.getByRole('button', { name: 'Save edit' }), line);
    line.release();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Moderate' })).toHaveFocus());
  });

  it('Remove post keeps the keyboard while removing and after a refusal', async () => {
    const line = held('staff/forum/posts/71/remove', refused);
    await open();
    const button = screen.getByRole('button', { name: 'Remove post' });
    await pressAndInsist(button, line);
    line.release();
    await staysAfterRefusal(button);
  });
});

describe('hosting a show', () => {
  it('keeps the keyboard while hosting and after a refusal', async () => {
    server.use(
      http.get(api('auth/profile'), () =>
        ok({ user: { id: 1, username: 'host', role: 'user', money: 1000 } })
      ),
      http.get(api('competition/disciplines'), () =>
        ok({ disciplines: ['Dressage'], disciplineDetails: [] })
      ),
      http.get(api('shows/hosting'), () =>
        ok({ hostedThisWeek: 0, weeklyLimit: 10, weekStartedAt: '2026-10-19T04:00:00.000Z' })
      )
    );
    const line = held('shows/create', refused);
    const user = userEvent.setup();
    show(<CreateShowDialog open onOpenChange={() => undefined} />, AuthProvider);
    await user.type(await screen.findByLabelText(/show name/i), 'Starlit Dressage Cup');
    const discipline = await screen.findByLabelText(/discipline/i);
    await waitFor(() => expect(within(discipline).getByText('Dressage')).toBeInTheDocument());
    await user.selectOptions(discipline, 'Dressage');
    await user.selectOptions(screen.getByLabelText(/^level/i), '3');
    await user.clear(screen.getByLabelText(/entry fee/i));
    await user.type(screen.getByLabelText(/entry fee/i), '5');
    const button = screen.getByRole('button', { name: /^host show/i });
    await pressAndInsist(button, line);
    line.release();
    await staysAfterRefusal(button);
  });
});
