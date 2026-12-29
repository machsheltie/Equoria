/**
 * Equoria-xtbj5: the ridden entry window opens on a horse that can enter, or on
 * none, with why in words. Real page and hooks; only the network is stubbed.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import CompetitionBrowserPage from '../CompetitionBrowserPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const closes = new Date(Date.now() + 3 * 24 * 3_600_000).toISOString();
const tooYoung = 'This horse is too young to compete. Horses compete from age 3 to 20.';
const noRider = 'This horse needs an assigned rider to enter.';
const nobody = 'None of your horses can enter this show. The list says why for each one.';

/** A refusal for each of the two horses; `null` means it can enter. */
type Verdicts = [string | null, string | null];

const show = (id: number, name: string) => ({
  id,
  name,
  discipline: 'Dressage',
  showType: 'ridden',
  runDate: closes,
  closeDate: closes,
  prizePool: 100,
  entryFee: 0,
  status: 'open',
});

const entryList = (showId: number, verdicts: Verdicts) =>
  http.get(`${base}/api/v1/competition/show/${showId}/entry-options`, () =>
    HttpResponse.json({
      success: true,
      data: {
        show: { id: showId },
        horses: verdicts.map((reason, i) => ({
          horseId: i + 1,
          eligible: reason === null,
          reason,
        })),
      },
    })
  );

function renderPage(first: Verdicts, second: Verdicts = [null, null]) {
  server.use(
    entryList(1, first),
    entryList(2, second),
    http.get(`${base}/api/v1/competition`, () =>
      HttpResponse.json({
        success: true,
        data: [show(1, 'Silverbrook Dressage Cup'), show(2, 'Ashford Dressage Cup')],
      })
    )
  );
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={['/competitions']}>
          <CompetitionBrowserPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return userEvent.setup();
}

async function openShow(user: ReturnType<typeof userEvent.setup>, name: string) {
  const panel = await screen.findByTestId('ridden-tab-panel');
  await user.click(await within(panel).findByText(name));
  const select = (await screen.findByTestId('competition-entry-horse-select')) as HTMLSelectElement;
  await waitFor(() =>
    expect(screen.queryByTestId('competition-entry-checking')).not.toBeInTheDocument()
  );
  return select;
}

async function closeShow(user: ReturnType<typeof userEvent.setup>) {
  await user.keyboard('{Escape}');
  await waitFor(() =>
    expect(screen.queryByTestId('competition-detail-modal')).not.toBeInTheDocument()
  );
}

const enterButton = () => screen.getByTestId('enter-competition-button');

describe('the ridden entry window when a horse cannot enter', () => {
  it('chooses no horse and says why when none can enter', async () => {
    const user = renderPage([tooYoung, noRider]);
    const select = await openShow(user, 'Silverbrook Dressage Cup');
    expect(select.value).toBe('');
    expect(screen.getByText(nobody)).toBeInTheDocument();
    expect(enterButton()).toBeDisabled();
    expect(within(select).getByRole('option', { name: new RegExp(tooYoung) })).toBeDisabled();
    expect(within(select).getByRole('option', { name: new RegExp(noRider) })).toBeDisabled();
  });

  it('drops a horse picked for another show when it cannot enter this one', async () => {
    const user = renderPage([null, null], [null, noRider]);
    const select = await openShow(user, 'Silverbrook Dressage Cup');
    await user.selectOptions(select, '2');
    await closeShow(user);

    const next = await openShow(user, 'Ashford Dressage Cup');
    expect(next.value).toBe('1');
    expect(enterButton()).toBeEnabled();
    expect(screen.queryByTestId('competition-entry-reason')).not.toBeInTheDocument();
    expect(screen.queryByText(nobody)).not.toBeInTheDocument();
  });

  it('keeps a horse picked for another show when it can enter this one', async () => {
    const user = renderPage([null, null]);
    const select = await openShow(user, 'Silverbrook Dressage Cup');
    await user.selectOptions(select, '2');
    await closeShow(user);

    const next = await openShow(user, 'Ashford Dressage Cup');
    expect(next.value).toBe('2');
    expect(enterButton()).toBeEnabled();
  });

  it('keeps the horse on screen with its new reason after a refused entry', async () => {
    const user = renderPage([null, tooYoung]);
    const select = await openShow(user, 'Silverbrook Dressage Cup');
    expect(select.value).toBe('1');
    server.use(
      entryList(1, [noRider, tooYoung]),
      http.post(`${base}/api/v1/competition/enter`, () =>
        HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 400 })
      )
    );
    await user.click(enterButton());
    expect(await screen.findByTestId('competition-entry-reason')).toHaveTextContent(noRider);
    expect(select.value).toBe('1');
    expect(enterButton()).toBeDisabled();
  });
});
