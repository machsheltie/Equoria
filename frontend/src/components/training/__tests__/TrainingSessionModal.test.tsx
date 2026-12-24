import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '../../../test/msw/server';
import type { TrainableHorse } from '@/lib/api-client';
import TrainingSessionModal from '../TrainingSessionModal';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const mockHorse: TrainableHorse = {
  id: 1,
  name: 'Thunder',
  gender: 'Stallion',
  age: 5,
  canTrain: true,
  bestDisciplines: ['Barrel Racing'],
};

const renderModal = (onClose: () => void = vi.fn()) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <TrainingSessionModal horse={mockHorse} onClose={onClose} />
    </QueryClientProvider>
  );
};

/**
 * Equoria-krjw5 — Invalid Date sentinel.
 *
 * TrainingSessionModal formats one date field in its status summary:
 *   - DisciplineStatus.nextEligibleDate (cooldown label)
 *
 * It is optional/nullable and can arrive as a non-parseable string at runtime.
 * Without an isNaN(getTime()) guard, `new Date(x).toLocaleString()` renders the
 * literal "Invalid Date". These tests serve the real failure mode through the
 * real fetch path (MSW override of the actual training-status endpoint — no
 * mock of the api-client per CLAUDE.md §3) and assert the honest "Date
 * unavailable" fallback. Sentinel-positive: a modal WITHOUT the guard renders
 * "Invalid Date" and fails the `queryByText(/Invalid Date/i)` assertion.
 */
describe('TrainingSessionModal — Invalid Date handling (Equoria-krjw5)', () => {
  it('renders "Date unavailable", not "Invalid Date", for an unparseable nextEligibleDate', async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId/:discipline`, ({ params }) =>
        HttpResponse.json({
          success: true,
          data: {
            discipline: params.discipline,
            score: 42,
            nextEligibleDate: 'not-a-date',
            lastTrainedAt: '2025-12-01T00:00:00Z',
          },
        })
      )
    );

    renderModal();

    await waitFor(() => {
      expect(screen.getByText(/Cooldown until Date unavailable/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Invalid Date/i)).not.toBeInTheDocument();
  });

  it('renders the real formatted cooldown when nextEligibleDate is a valid ISO string (guard does not break the happy path)', async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId/:discipline`, ({ params }) =>
        HttpResponse.json({
          success: true,
          data: {
            discipline: params.discipline,
            score: 42,
            nextEligibleDate: '2025-12-10T00:00:00Z',
            lastTrainedAt: '2025-12-01T00:00:00Z',
          },
        })
      )
    );

    renderModal();

    await waitFor(() => {
      expect(screen.getByText(/Cooldown until /i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Date unavailable/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Invalid Date/i)).not.toBeInTheDocument();
  });

  it('shows "Ready" (not a date) when nextEligibleDate is null, never "Invalid Date"', async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId/:discipline`, ({ params }) =>
        HttpResponse.json({
          success: true,
          data: {
            discipline: params.discipline,
            score: 42,
            nextEligibleDate: null,
            lastTrainedAt: '2025-12-01T00:00:00Z',
          },
        })
      )
    );

    renderModal();

    await waitFor(() => {
      expect(screen.getByText(/Score 42 - Ready/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Invalid Date/i)).not.toBeInTheDocument();
  });
});

/**
 * Equoria-8l8zc — GameDialog migration.
 *
 * The modal moved off its hand-rolled `fixed inset-0` portal overlay (manual
 * backdrop-click `onClick={onClose}`) to GameDialog. These assert the dialog
 * semantics the native Dialog primitive now owns: a real `role="dialog"`
 * element, an accessible name wired to the horse-name title, and Escape /
 * outside-interaction dismissal routing back through `onClose`. This is the
 * re-expressed intent of the prior backdrop-click-to-close behavior.
 */
describe('TrainingSessionModal — GameDialog migration (Equoria-8l8zc)', () => {
  it('renders a role="dialog" element with an accessible name (the horse name)', async () => {
    renderModal();

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    // The GameDialogTitle (horse name) wires aria-labelledby on the content.
    const labelledById = dialog.getAttribute('aria-labelledby');
    expect(labelledById).toBeTruthy();
    const titleEl = document.getElementById(labelledById!);
    expect(titleEl?.textContent).toContain('Thunder');
  });

  it('calls onClose when Escape is pressed (GameDialog dismissal)', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderModal(onClose);

    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose on outside interaction (GameDialog dismissal)', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderModal(onClose);

    await screen.findByRole('dialog');
    await user.click(document.body);

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

/**
 * Equoria-576c0.1 — weekly training adds a flat +5 (owner ruling 2026-10-23).
 *
 * Old contract: the modal showed a "Trait Modifiers" panel built from fixed
 * per-discipline lists (the same for every horse), per-discipline trait badges on
 * the picker, and an expected score that added those invented modifiers to the
 * base. The server never applied them; the ruling removes the chips.
 */
describe('TrainingSessionModal — flat +5, no trait chips (Equoria-576c0.1)', () => {
  it('shows no trait modifiers panel or trait badges, and expects current score + 5', async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId/:discipline`, ({ params }) =>
        HttpResponse.json({
          success: true,
          data: {
            discipline: params.discipline,
            score: 40,
            expectedDisciplineGain: 5, // Equoria-i6lbj: the server now sends the gain
            nextEligibleDate: null,
            lastTrainedAt: null,
          },
        })
      )
    );

    renderModal();

    await waitFor(() => {
      expect(screen.getByText(/Score 40 - Ready/i)).toBeInTheDocument();
    });
    expect(screen.queryByTestId('trait-modifiers-section')).not.toBeInTheDocument();
    expect(screen.queryByText(/trait modifiers/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('discipline-trait-indicators')).not.toBeInTheDocument();
    expect(screen.getByTestId('expected-score-value')).toHaveTextContent('45');
  });
});

/**
 * Equoria-yucph — the trainer's fee is on the train button (owner rulings
 * 2026-10-22 and 2026-10-26: one click, one advertised charge, the fee on the
 * button, no receipt or balance preview). The fee comes from the real
 * trainer-assignments endpoint, the same source the horse page uses.
 */
describe('TrainingSessionModal — trainer fee on the train button (Equoria-yucph)', () => {
  const assignment = (overrides: Record<string, unknown> = {}) => ({
    id: 7,
    trainerId: 31,
    horseId: mockHorse.id,
    horseName: mockHorse.name,
    trainerName: 'Alice Thornton',
    trainerPersonality: 'patient',
    trainerSessionRate: 250,
    startDate: '2026-10-01T00:00:00Z',
    isActive: true,
    ...overrides,
  });

  it("reads 'Train Horse' with the assigned trainer's fee", async () => {
    server.use(
      http.get(`${base}/api/v1/trainers/assignments`, () =>
        HttpResponse.json({ success: true, data: [assignment()] })
      )
    );

    renderModal();

    const button = await screen.findByRole('button', { name: /Train Horse\s*250/ });
    expect(button).toBeEnabled();
    expect(screen.queryByRole('button', { name: /Start Training/i })).not.toBeInTheDocument();
  });

  it('ignores a trainer assigned to a different horse', async () => {
    server.use(
      http.get(`${base}/api/v1/trainers/assignments`, () =>
        HttpResponse.json({ success: true, data: [assignment({ horseId: 99 })] })
      )
    );

    renderModal();

    await screen.findByRole('dialog');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Start Training/i })).toBeInTheDocument()
    );
    expect(screen.queryByRole('button', { name: /Train Horse/i })).not.toBeInTheDocument();
  });
});

/** Equoria-6m8zv: the status line shows the server's refusal, not "Ready". */
describe("TrainingSessionModal — the server's verdict", () => {
  it('shows why the horse cannot train when the server refuses it with no cooldown', async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId/:discipline`, ({ params }) =>
        HttpResponse.json({
          success: true,
          data: {
            discipline: params.discipline,
            eligible: false,
            reason: 'A horse in Bad health cannot train - visit the Vet',
            score: 12,
            nextEligibleDate: null,
          },
        })
      )
    );

    renderModal();

    expect(
      await screen.findByText(/Score 12 - A horse in Bad health cannot train - visit the Vet/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/Score 12 - Ready/i)).not.toBeInTheDocument();
  });
});

/**
 * Equoria-i6lbj: the expected new score uses the server's gain for this horse
 * (+6 for a revealed active Eager Learner, +5 otherwise), never a fixed 5, and
 * shows no plausible number while the status is unresolved or has failed.
 */
describe('TrainingSessionModal — expected score from the server gain (Equoria-i6lbj)', () => {
  const statusWith = (data: Record<string, unknown>) =>
    http.get(`${base}/api/v1/training/status/:horseId/:discipline`, ({ params }) =>
      HttpResponse.json({
        success: true,
        data: { discipline: params.discipline, nextEligibleDate: null, ...data },
      })
    );

  it('shows current + 6 when the server reports a gain of 6', async () => {
    server.use(statusWith({ score: 40, expectedDisciplineGain: 6 }));
    renderModal();
    await waitFor(() => {
      expect(screen.getByTestId('expected-score-value')).toHaveTextContent('46');
    });
    expect(screen.getByText(/Current: 40 \+ 6/)).toBeInTheDocument();
  });

  it('shows current + 5 when the server reports a gain of 5', async () => {
    server.use(statusWith({ score: 40, expectedDisciplineGain: 5 }));
    renderModal();
    await waitFor(() => {
      expect(screen.getByTestId('expected-score-value')).toHaveTextContent('45');
    });
    expect(screen.getByText(/Current: 40 \+ 5/)).toBeInTheDocument();
  });

  it('shows Pending, with no number or sum, while the status is loading', async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId/:discipline`, async () => {
        await new Promise(() => undefined);
        return HttpResponse.json({});
      })
    );
    renderModal();
    expect(screen.getByTestId('expected-score-value')).toHaveTextContent('Pending');
    expect(screen.getByTestId('expected-score-display')).not.toHaveTextContent(/\d/);
  });

  it('shows Unavailable, with no number or sum, when the status fails', async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId/:discipline`, () =>
        HttpResponse.json({ success: false, message: 'nope' }, { status: 500 })
      )
    );
    renderModal();
    await waitFor(() => {
      expect(screen.getByTestId('expected-score-value')).toHaveTextContent('Unavailable');
    });
    expect(screen.getByTestId('expected-score-display')).not.toHaveTextContent(/\d/);
  });

  // Equoria-i6lbj fix round 1: this test used to expect "Pending" for an answered
  // status with no gain, which claims it is still loading. The server did answer,
  // so the value is unknown: the honest marker is an em dash ("Pending" is loading
  // only), and "Score null" never reaches the player.
  it('shows an em dash, not Pending, when the server answered with no gain (null)', async () => {
    server.use(statusWith({ score: null, expectedDisciplineGain: null }));
    renderModal();
    await waitFor(() => {
      expect(screen.getByTestId('expected-score-value')).toHaveTextContent('—');
    });
    expect(screen.getByTestId('expected-score-value')).not.toHaveTextContent('Pending');
    expect(screen.queryByText(/score null/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Training score —/)).toBeInTheDocument();
    expect(screen.getByTestId('expected-score-display')).toHaveTextContent(
      'Expected New Training Score:'
    );
  });

  it('announces loading with role status and aria-busy', () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId/:discipline`, async () => {
        await new Promise(() => undefined);
        return HttpResponse.json({});
      })
    );
    renderModal();
    const el = screen.getByTestId('expected-score-value');
    expect(el).toHaveAttribute('role', 'status');
    expect(el).toHaveAttribute('aria-busy', 'true');
  });

  it('shows an alert with a working Try again when the status fails', async () => {
    let calls = 0;
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId/:discipline`, ({ params }) => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json({ success: false, message: 'nope' }, { status: 500 });
        }
        return HttpResponse.json({
          success: true,
          data: {
            discipline: params.discipline,
            nextEligibleDate: null,
            score: 40,
            expectedDisciplineGain: 5,
          },
        });
      })
    );
    renderModal();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByRole('alert')).toHaveTextContent('The training status could not be loaded.');
    await userEvent.click(retry);
    await waitFor(() => {
      expect(screen.getByTestId('expected-score-value')).toHaveTextContent('45');
    });
  });

  // Equoria-kuigk: Try again is the shared Button (44px target), is locked while the
  // refetch runs, and the value that arrives after the retry is announced.
  it('locks Try again while the retry runs, then announces the value that arrives', async () => {
    let calls = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId/:discipline`, async ({ params }) => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json({ success: false, message: 'nope' }, { status: 500 });
        }
        await gate;
        return HttpResponse.json({
          success: true,
          data: {
            discipline: params.discipline,
            nextEligibleDate: null,
            score: 40,
            expectedDisciplineGain: 5,
          },
        });
      })
    );
    renderModal();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(retry).toHaveClass('h-11');
    expect(retry).toBeEnabled();
    await userEvent.click(retry);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled();
    });
    expect(screen.getByRole('button', { name: 'Try again' })).toHaveAttribute('aria-busy', 'true');
    const value = screen.getByTestId('expected-score-value');
    expect(value).toHaveAttribute('role', 'status');
    expect(value).toHaveAttribute('aria-busy', 'true');
    release();
    await waitFor(() => {
      expect(screen.getByTestId('expected-score-value')).toHaveTextContent('45');
    });
    const resolved = screen.getByTestId('expected-score-value');
    expect(resolved).toHaveAttribute('role', 'status');
    expect(resolved).not.toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  // Equoria-0oay8 review 1: a refetch that fails after an earlier success leaves the
  // cached answer in place, but no old number may sit beside the error.
  it('shows no cached expected score beside the error when a refetch fails after a success', async () => {
    let fail = false;
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId/:discipline`, ({ params }) => {
        if (fail) {
          return HttpResponse.json({ success: false, message: 'nope' }, { status: 500 });
        }
        return HttpResponse.json({
          success: true,
          data: {
            discipline: params.discipline,
            nextEligibleDate: null,
            score: 40,
            expectedDisciplineGain: 5,
          },
        });
      })
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <TrainingSessionModal horse={mockHorse} onClose={vi.fn()} />
      </QueryClientProvider>
    );
    await waitFor(() => {
      expect(screen.getByTestId('expected-score-value')).toHaveTextContent('45');
    });
    expect(screen.getByText(/Current: 40 \+ 5/)).toBeInTheDocument();

    fail = true;
    await queryClient.invalidateQueries({
      queryKey: ['training', mockHorse.id, 'status', 'Barrel Racing'],
    });

    await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByText('Status unavailable')).toBeInTheDocument();
    expect(screen.getByTestId('expected-score-value')).toHaveTextContent('Unavailable');
    expect(screen.getByTestId('expected-score-display')).not.toHaveTextContent(/\d/);
    expect(screen.queryByText(/Current:/)).not.toBeInTheDocument();
  });

  // Equoria-0oay8: a failed status read must never leave the window on "Ready" or
  // on "Awaiting status...". This test is the first-time failure (nothing cached);
  // the cached-then-failed case is the "shows no cached expected score" test above.
  it('replaces the summary with an unavailable line and Try again when the status fails', async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId/:discipline`, () =>
        HttpResponse.json({ success: false, message: 'nope' }, { status: 500 })
      )
    );
    renderModal();
    await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByText('Status unavailable')).toBeInTheDocument();
    expect(screen.getByText('The training status could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByText(/Ready/)).not.toBeInTheDocument();
    expect(screen.queryByText('Awaiting status...')).not.toBeInTheDocument();
  });

  // Equoria-2fg5w: the retry belongs to one discipline, keyboard focus lands somewhere
  // sensible after it settles, and a retry that fails again is announced anew.
  describe('Try again (Equoria-2fg5w)', () => {
    const statusUrl = `${base}/api/v1/training/status/:horseId/:discipline`;
    const okBody = (discipline: unknown) =>
      HttpResponse.json({
        success: true,
        data: { discipline, nextEligibleDate: null, score: 40, expectedDisciplineGain: 5 },
      });
    const failBody = () => HttpResponse.json({ success: false, message: 'nope' }, { status: 500 });
    const makeGate = () => {
      let open: () => void = () => undefined;
      const promise = new Promise<void>((resolve) => {
        open = resolve;
      });
      return { promise, open };
    };

    it('does not show another discipline as failed while a retry runs for the first', async () => {
      const retryGate = makeGate();
      const dressageGate = makeGate();
      let barrelCalls = 0;
      server.use(
        http.get(statusUrl, async ({ params }) => {
          if (params.discipline === 'Barrel Racing') {
            barrelCalls += 1;
            if (barrelCalls === 1) return failBody();
            await retryGate.promise;
            return failBody();
          }
          await dressageGate.promise;
          return okBody(params.discipline);
        })
      );
      renderModal();
      await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled();
      });
      await userEvent.click(screen.getByRole('button', { name: /Dressage/ }));
      // Dressage has not failed; it is loading.
      expect(screen.queryByText('Status unavailable')).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
      expect(screen.getByTestId('expected-score-value')).toHaveTextContent('Pending');
      retryGate.open();
      dressageGate.open();
      await waitFor(() => {
        expect(screen.getByTestId('expected-score-value')).toHaveTextContent('45');
      });
    });

    it('puts focus on the value when Try again succeeds, never on the dialog body', async () => {
      let calls = 0;
      server.use(
        http.get(statusUrl, ({ params }) => {
          calls += 1;
          return calls === 1 ? failBody() : okBody(params.discipline);
        })
      );
      renderModal();
      await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
      await waitFor(() => {
        expect(screen.getByTestId('expected-score-value')).toHaveTextContent('45');
      });
      await waitFor(() => {
        expect(screen.getByTestId('expected-score-value')).toHaveFocus();
      });
      expect(document.body).not.toHaveFocus();
    });

    // jsdom keeps focus on a disabled button; a browser drops it to the body (or the
    // dialog). The helper emulates that so the focus-restoring effect is exercised.
    const retryFailsAgainWithFocusLost = async (focusDialog: boolean) => {
      const retryGate = makeGate();
      let calls = 0;
      server.use(
        http.get(statusUrl, async () => {
          calls += 1;
          if (calls > 1) await retryGate.promise;
          return failBody();
        })
      );
      renderModal();
      await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled();
      });
      // jsdom's blur() does nothing on a disabled button, so focus is moved to the
      // dialog first (and off it again for the body variant), as a browser would.
      const dialog = screen.getByRole('dialog');
      dialog.focus();
      if (!focusDialog) dialog.blur();
      expect(screen.getByRole('button', { name: 'Try again' })).not.toHaveFocus();
      retryGate.open();
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
      });
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Try again' })).toHaveFocus();
      });
    };

    it('puts focus back on an enabled Try again when the retry fails again (focus fell to the body)', async () => {
      await retryFailsAgainWithFocusLost(false);
    });

    it('puts focus back on an enabled Try again when the retry fails again (focus fell to the dialog)', async () => {
      await retryFailsAgainWithFocusLost(true);
    });

    it("keeps another discipline's Try again locked when an earlier retry settles first", async () => {
      const gateA = makeGate();
      const gateB = makeGate();
      const calls: Record<string, number> = {};
      server.use(
        http.get(statusUrl, async ({ params }) => {
          const d = String(params.discipline);
          calls[d] = (calls[d] ?? 0) + 1;
          if (calls[d] > 1) await (d === 'Barrel Racing' ? gateA : gateB).promise;
          return failBody();
        })
      );
      renderModal();
      await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled();
      });
      await userEvent.click(screen.getByRole('button', { name: /Dressage/ }));
      await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled();
      });
      gateA.open();
      // Barrel Racing's retry has settled; Dressage's is still running.
      await waitFor(() => {
        expect(calls['Barrel Racing']).toBe(2);
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled();
      gateB.open();
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
      });
    });

    it("does not announce a retried discipline's failure on the one the player moved to", async () => {
      const gateA = makeGate();
      let barrelCalls = 0;
      server.use(
        http.get(statusUrl, async ({ params }) => {
          if (params.discipline === 'Barrel Racing') {
            barrelCalls += 1;
            if (barrelCalls > 1) await gateA.promise;
          }
          return failBody();
        })
      );
      renderModal();
      await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled();
      });
      await userEvent.click(screen.getByRole('button', { name: /Dressage/ }));
      const dressageAlert = await screen.findByRole('alert');
      gateA.open();
      await waitFor(() => {
        expect(barrelCalls).toBe(2);
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.getByRole('alert')).toBe(dressageAlert);
    });

    it('announces a retry that fails again as a new alert', async () => {
      server.use(http.get(statusUrl, () => failBody()));
      renderModal();
      const retry = await screen.findByRole('button', { name: 'Try again' });
      const firstAlert = screen.getByRole('alert');
      await userEvent.click(retry);
      await waitFor(() => {
        expect(firstAlert).not.toBeInTheDocument();
      });
      const secondAlert = screen.getByRole('alert');
      expect(secondAlert).toHaveTextContent('The training status could not be loaded.');
      expect(secondAlert).not.toBe(firstAlert);
    });

    it('leaves focus alone when the player moved on to another discipline', async () => {
      const retryGate = makeGate();
      let barrelCalls = 0;
      server.use(
        http.get(statusUrl, async ({ params }) => {
          if (params.discipline === 'Barrel Racing') {
            barrelCalls += 1;
            if (barrelCalls === 1) return failBody();
            await retryGate.promise;
            return okBody(params.discipline);
          }
          return okBody(params.discipline);
        })
      );
      renderModal();
      await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
      const dressage = screen.getByRole('button', { name: /Dressage/ });
      await userEvent.click(dressage);
      retryGate.open();
      await waitFor(() => {
        expect(screen.getByTestId('expected-score-value')).toHaveTextContent('45');
      });
      expect(dressage).toHaveFocus();
    });
  });
});
