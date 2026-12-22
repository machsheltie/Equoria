/**
 * Equoria-eb13w: a ridden show takes only horses at its level, and the player
 * sees that before pressing Enter. The card and the entry window print the
 * show's levels; a horse the server would refuse stays in the picker, disabled,
 * with the server's reason. Real page and hooks; only the network is stubbed.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, delay, http } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { showLevelLabel } from '@/lib/utils/showLevelLabel';
import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import CompetitionBrowserPage from '../CompetitionBrowserPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const closes = new Date(Date.now() + 3 * 24 * 3_600_000).toISOString();
const refusal = 'This show is for Level 3 to 6 horses in Dressage. This horse is Level 1.';

const horseOption = (horseId: number, name: string, eligible: boolean) => ({
  horseId,
  name,
  alreadyEntered: false,
  eligible,
  code: eligible ? null : 'showLevelRequired',
  reason: eligible ? null : refusal,
  rider: null,
  groom: null,
});

/** Horse 1 is out of level, horse 2 ('Midnight Dream') is in it. */
const entryList = () =>
  HttpResponse.json({
    success: true,
    data: {
      show: { id: 1, name: 'Silverbrook Dressage Cup', levelMin: 3, levelMax: 6 },
      horses: [horseOption(1, 'Storm Runner', false), horseOption(2, 'Midnight Dream', true)],
    },
  });

const entryListUrl = `${base}/api/v1/competition/show/1/entry-options`;

function renderPage(url = '/competitions') {
  server.use(
    http.get(`${base}/api/v1/competition`, () =>
      HttpResponse.json({
        success: true,
        data: [
          {
            id: 1,
            name: 'Silverbrook Dressage Cup',
            discipline: 'Dressage',
            showType: 'ridden',
            runDate: closes,
            closeDate: closes,
            prizePool: 100,
            entryFee: 0,
            status: 'open',
            levelMin: 3,
            levelMax: 6,
          },
        ],
      })
    )
  );
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[url]}>
          <CompetitionBrowserPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

async function openShow() {
  const user = userEvent.setup();
  const panel = await screen.findByTestId('ridden-tab-panel');
  await user.click(await within(panel).findByText('Silverbrook Dressage Cup'));
  const select = (await screen.findByTestId('competition-entry-horse-select')) as HTMLSelectElement;
  return { user, select };
}

const enterButton = () => screen.getByTestId('enter-competition-button');

describe('a ridden show prints its levels and judges each horse before entry', () => {
  it('prints the levels on the card and in the entry window', async () => {
    server.use(http.get(entryListUrl, entryList));
    renderPage();
    expect(await screen.findByTestId('competition-level')).toHaveTextContent('Levels 3 to 6');
    await openShow();
    expect(screen.getByTestId('show-level')).toHaveTextContent('Levels 3 to 6');
    expect(screen.queryByText(/no specific requirements/i)).not.toBeInTheDocument();
  });

  it('picks the first horse that can enter and disables the others with their reason', async () => {
    server.use(http.get(entryListUrl, entryList));
    renderPage();
    const { select } = await openShow();
    await waitFor(() => expect(select.value).toBe('2'));
    const outOfLevel = within(select).getByRole('option', { name: /Storm Runner/ });
    expect(outOfLevel).toBeDisabled();
    expect(outOfLevel).toHaveTextContent(refusal);
    expect(enterButton()).toBeEnabled();
    expect(screen.queryByTestId('competition-entry-reason')).not.toBeInTheDocument();
  });

  it('keeps a horse chosen by link, says why it cannot enter and keeps Enter off', async () => {
    server.use(http.get(entryListUrl, entryList));
    renderPage('/competitions?horseId=1');
    const { select } = await openShow();
    expect(await screen.findByTestId('competition-entry-reason')).toHaveTextContent(refusal);
    expect(select.value).toBe('1');
    expect(enterButton()).toBeDisabled();
  });

  it('keeps Enter off while the horses are still being judged', async () => {
    server.use(
      http.get(entryListUrl, async () => {
        await delay('infinite');
        return entryList();
      })
    );
    renderPage();
    await openShow();
    expect(enterButton()).toBeDisabled();
    expect(screen.getByTestId('competition-entry-checking')).toBeInTheDocument();
  });

  it('offers Try again when the horses cannot be judged', async () => {
    let calls = 0;
    server.use(
      http.get(entryListUrl, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 500 })
          : entryList();
      })
    );
    renderPage();
    const { user, select } = await openShow();
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(enterButton()).toBeDisabled();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
    await user.click(again);
    await waitFor(() => expect(select.value).toBe('2'));
    expect(enterButton()).toBeEnabled();
  });

  it('words a level refusal from the server and reads the horses again', async () => {
    let listReads = 0;
    server.use(
      http.get(entryListUrl, () => {
        listReads += 1;
        return entryList();
      }),
      http.post(`${base}/api/v1/competition/enter`, () =>
        HttpResponse.json(
          { success: false, code: 'showLevelRequired', message: 'RAW-SERVER-TEXT' },
          { status: 400 }
        )
      )
    );
    renderPage();
    const { user } = await openShow();
    await waitFor(() => expect(enterButton()).toBeEnabled());
    const before = listReads;
    await user.click(enterButton());
    expect(await screen.findByTestId('error-message')).toHaveTextContent(
      "That horse isn't at this show's level."
    );
    await waitFor(() => expect(listReads).toBeGreaterThan(before));
  });
});

describe('showLevelLabel', () => {
  it.each([
    [1, 999, 'Every level'],
    [0, 20, 'Every level'],
    [4, 4, 'Level 4'],
    [6, 10, 'Levels 6 to 10'],
    [1, 5, 'Levels 1 to 5'],
    [5, 999, 'Level 5 and up'],
  ])('words %i to %i as "%s"', (min, max, words) => {
    expect(showLevelLabel(min, max)).toBe(words);
  });

  it('says nothing when the levels are not known', () => {
    expect(showLevelLabel(undefined, undefined)).toBeNull();
  });
});
