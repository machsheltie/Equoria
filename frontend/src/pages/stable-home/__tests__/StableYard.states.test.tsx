/**
 * Every state of the stable yard (Equoria-7ho8q.5; build plan section 7), with
 * the real hook and API client.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { onlineManager } from '@tanstack/react-query';
import {
  answer,
  failing,
  isLit,
  line,
  opening,
  renderYard,
  residents,
  roundsLabels,
  serveYard,
  slate,
  stall,
  standouts,
  tryAgain,
  type ReadName,
} from './yardTestKit';

const reads: ReadName[] = ['stableHome', 'horses', 'training'];
const never = () => new Promise<Response>(() => {});
const door = () => screen.getByRole('link', { name: 'View Horses' });
const serverWords = /breedProfiles/;

/** All three counts as they are when everything loaded. */
async function expectAllKnown() {
  await waitFor(() => {
    expect(line('Requires Care', '2')).toBeInTheDocument();
    expect(line('Can Train', '3')).toBeInTheDocument();
    expect(line('Breedable Mares', '4')).toBeInTheDocument();
  });
  expect(await screen.findByRole('link', { name: /^Emberdawn/ })).toBeInTheDocument();
}

afterEach(() => onlineManager.setOnline(true));

describe('while loading', () => {
  it('stands at once: door, lamplit empty stalls, three lines with a dash', async () => {
    reads.forEach((name) => answer(name, never));
    renderYard();

    const loading = screen.getAllByRole('status');
    expect(loading).toHaveLength(1);
    expect(loading[0]).toHaveTextContent('Loading your stable');
    expect(door()).toHaveAttribute('href', '/stable');
    for (const place of [1, 2, 3] as const) {
      expect(isLit(place)).toBe(true);
      expect(stall(place)).toHaveTextContent('');
    }
    for (const label of roundsLabels) {
      expect(line(label, 'not known yet')).toHaveTextContent('—');
    }
    expect(slate()).not.toHaveTextContent(/\d/);
    expect(tryAgain()).toHaveLength(0);
  });

  it('fills each part as its own read arrives', async () => {
    serveYard();
    answer('stableHome', never);
    answer('training', never);
    renderYard();

    expect(await screen.findByRole('link', { name: 'Requires Care, 2' })).toBeInTheDocument();
    expect(line('Can Train', 'not known yet')).toBeInTheDocument();
    expect(line('Breedable Mares', 'not known yet')).toBeInTheDocument();
    expect(isLit(1)).toBe(true);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('stops saying so when everything is in', async () => {
    serveYard();
    renderYard();
    await expectAllKnown();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(tryAgain()).toHaveLength(0);
  });
});

describe('when a read fails', () => {
  it('standouts: dark stalls, one message and one Try Again on the first sill', async () => {
    const user = userEvent.setup();
    serveYard();
    answer('stableHome', failing);
    renderYard();

    expect(await within(stall(1)).findByRole('alert')).toHaveTextContent(
      'The standouts did not load.'
    );
    await waitFor(() => expect(line('Requires Care', '2')).toBeInTheDocument());
    await waitFor(() => expect(line('Can Train', '3')).toBeInTheDocument());
    expect(line('Breedable Mares', 'not known yet')).toBeInTheDocument();
    expect(door()).toBeInTheDocument();
    expect([1, 2, 3].some((place) => isLit(place as 1 | 2 | 3))).toBe(false);
    expect(document.body).not.toHaveTextContent(serverWords);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(tryAgain()).toHaveLength(1);

    serveYard();
    await user.click(tryAgain()[0]);
    // The button goes; the player stays at the stall it was in.
    expect(stall(1)).toHaveFocus();
    await expectAllKnown();
    expect(stall(1)).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    { read: 'horses', failed: 'Requires Care', known: ['Can Train', '3'] },
    { read: 'training', failed: 'Can Train', known: ['Requires Care', '2'] },
    { read: 'profile', failed: 'Can Train', known: ['Requires Care', '2'] },
  ] as const)(
    '$read: a dash that still opens the roster, and one Try Again on the slate',
    async ({ read, failed, known }) => {
      const user = userEvent.setup();
      serveYard();
      answer(read, failing);
      const { client, unmount } = renderYard();

      expect(await within(slate()).findByRole('alert')).toBeInTheDocument();
      expect(line(failed, 'not known yet')).toHaveAttribute(
        'href',
        expect.stringMatching(/^\/stable\?show=/)
      );
      await waitFor(() => expect(line(known[0], known[1])).toBeInTheDocument());
      expect(await screen.findByRole('link', { name: /^Emberdawn/ })).toBeInTheDocument();
      expect(tryAgain()).toHaveLength(1);

      if (read === 'profile') {
        answer('profile', () =>
          HttpResponse.json({ status: 'success', data: { user: { id: 1, username: 'rider' } } })
        );
      } else serveYard();
      await user.click(tryAgain()[0]);
      expect(slate()).toHaveFocus();
      await expectAllKnown();
      expect(tryAgain()).toHaveLength(0);
      unmount();
      client.clear();
    }
  );

  it('standouts and training: a message at each, and the slate recovers both', async () => {
    const user = userEvent.setup();
    serveYard();
    answer('stableHome', failing);
    answer('training', failing);
    renderYard();

    await waitFor(() => expect(tryAgain()).toHaveLength(2));
    await waitFor(() => expect(line('Requires Care', '2')).toBeInTheDocument());

    serveYard();
    await user.click(within(slate()).getByRole('button', { name: 'Try Again' }));
    await expectAllKnown();
    expect(tryAgain()).toHaveLength(0);
  });

  it('all three: one notice on the slate instead of its lines, and the door still works', async () => {
    const user = userEvent.setup();
    reads.forEach((name) => answer(name, failing));
    renderYard();

    const alert = await screen.findByText(/^Something went wrong on our end/);
    expect(slate()).toContainElement(alert);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(tryAgain()).toHaveLength(1);
    expect(document.body).not.toHaveTextContent(serverWords);
    expect(within(slate()).queryAllByRole('link')).toHaveLength(0);
    expect(stall(1)).toHaveTextContent('');
    expect(isLit(1)).toBe(false);
    expect(door()).toBeInTheDocument();

    serveYard();
    await user.click(tryAgain()[0]);
    expect(slate()).toHaveFocus();
    await expectAllKnown();
  });

  it('offline: says the connection is the problem, though two reads only pause', async () => {
    onlineManager.setOnline(false);
    answer('stableHome', () => HttpResponse.error());
    answer('horses', () => HttpResponse.error());
    renderYard();

    // The paused reads are known first; the other two fail a moment later.
    expect(slate()).toContainElement(await screen.findByText(/Can't reach the stable/));
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(tryAgain()).toHaveLength(1);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('a refresh that fails keeps what was there', async () => {
    serveYard();
    const { client } = renderYard();
    await expectAllKnown();

    reads.forEach((name) => answer(name, failing));
    await act(() => client.refetchQueries());
    await waitFor(() => expect(client.getQueryState(['horses'])?.status).toBe('error'));
    await expectAllKnown();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(tryAgain()).toHaveLength(0);
  });
});

describe('who looks out', () => {
  it('no horses: dark stalls, three zeros that are not links, and where to find one', async () => {
    serveYard({ openings: [], horses: [], canTrain: [], breedable: [] });
    renderYard();

    expect(await within(slate()).findByText('Your stalls are ready')).toBeInTheDocument();
    const rows = within(slate()).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual(roundsLabels.map((label) => `${label} 0`));
    expect(
      within(slate())
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')])
    ).toEqual([
      ['Horse Trader', '/marketplace/horse-trader'],
      ['Marketplace', '/marketplace/horses'],
    ]);
    for (const place of [1, 2, 3] as const) {
      expect(isLit(place)).toBe(false);
      expect(stall(place)).toHaveTextContent('');
    }
  });

  it('no horses is still true when only the standouts read failed', async () => {
    serveYard({ horses: [], canTrain: [] });
    answer('stableHome', failing);
    renderYard();
    expect(await within(slate()).findByText('Your stalls are ready')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(tryAgain()).toHaveLength(0);
  });

  it('a count of zero is not a link; the others are', async () => {
    serveYard({ canTrain: [] });
    renderYard();
    await waitFor(() => expect(slate()).toHaveTextContent('Can Train 0'));
    expect(screen.queryByRole('link', { name: /Can Train/ })).not.toBeInTheDocument();
    await waitFor(() => expect(within(slate()).getAllByRole('link')).toHaveLength(2));
    expect(slate()).not.toHaveTextContent('Your stalls are ready');
  });

  it.each([1, 2])('%i horses: the spare stalls are dark, silent and not links', async (count) => {
    serveYard({ openings: standouts.slice(0, count) });
    renderYard();
    await screen.findByRole('link', { name: /^Emberdawn/ });
    expect(screen.queryAllByRole('link', { name: /last night/ })).toHaveLength(count);
    for (const place of ([2, 3] as const).filter((p) => p > count)) {
      expect(isLit(place)).toBe(false);
      expect(stall(place)).toHaveTextContent('');
      expect(within(stall(place)).queryByRole('link')).not.toBeInTheDocument();
    }
  });

  it('one standout and two residents: only the standout is framed', async () => {
    serveYard({ openings: [standouts[0], residents[1], residents[2]] });
    const { container } = renderYard();
    await screen.findByRole('link', { name: 'Emberdawn, first last night, 1,058 points' });
    expect(container.querySelectorAll('.yard-honors__frame')).toHaveLength(1);
    expect(stall(1).querySelector('.yard-honors__frame')).not.toBeNull();
    expect(screen.getByRole('heading', { name: "Last Night's Standouts" })).toBeInTheDocument();
    expect(screen.queryByText('In the stable tonight')).not.toBeInTheDocument();
  });

  it('nobody showed: three residents, no frame, rank or points', async () => {
    serveYard({ openings: residents });
    const { container } = renderYard();
    await screen.findByRole('link', { name: 'Emberdawn, Mare, 6 years old, Friesian' });
    expect(screen.getByRole('link', { name: 'Windhaven, Stallion, 1 year old' })).toHaveTextContent(
      'Stallion · 1 yr'
    );
    expect(screen.getByRole('link', { name: 'Nightfall, 6 years old, Hanoverian' })).toBeVisible();
    expect(container.querySelector('.yard-honors__frame')).toBeNull();
    expect(container).not.toHaveTextContent(/1st|2nd|3rd|points?/);
    expect(screen.getByRole('heading', { name: 'In the stable tonight' })).toBeInTheDocument();
    // On the first sill only, and not read twice.
    expect(within(stall(1)).getByText('In the stable tonight')).toHaveAttribute(
      'aria-hidden',
      'true'
    );
    expect(stall(2)).not.toHaveTextContent('In the stable tonight');
  });

  it('no picture, or one that will not load: the crest, never a broken picture', async () => {
    serveYard({
      openings: [standouts[0], opening(12, "'quill", { breed: 'Zorse', rank: 2, points: 41 })],
    });
    renderYard();
    await screen.findByRole('link', { name: /^Emberdawn/ });
    expect(stall(2).querySelector('img')).toBeNull();
    expect(stall(2).querySelector('.yard-honors__crest')).toHaveTextContent('Q');

    const picture = stall(1).querySelector('img') as HTMLImageElement;
    expect(picture.getAttribute('src')).toBe('/images/breeds/cutout/friesian.webp');
    expect(stall(1).querySelector('.yard-honors__crest')).toBeNull();
    fireEvent.error(picture);
    expect(stall(1).querySelector('img')).toBeNull();
    expect(stall(1).querySelector('.yard-honors__crest')).toHaveTextContent('E');
    expect(stall(1)).toHaveTextContent('Emberdawn');
    expect(stall(1)).toHaveTextContent('1st · 1,058 points');
  });

  it('an unnamed horse is shown as unnamed, dimmed', async () => {
    serveYard({ openings: [opening(11, 'unnamed')] });
    renderYard();
    expect(await screen.findByText('unnamed')).toHaveClass('yard-honors__name--unnamed');
  });
});
