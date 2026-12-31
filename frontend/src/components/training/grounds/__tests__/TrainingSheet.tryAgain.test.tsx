/**
 * What the training popup and its parts held to, on the Training Grounds that took their
 * place (Equoria-dcpyc.12): Try Again never drops keyboard focus to the page
 * (Equoria-2fg5w), a date the server got wrong is never drawn as one (Equoria-krjw5), and a
 * horse of one is "1 year". Real components, hooks and apiClient; only HTTP is answered.
 */

import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { describe, it, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../../../test/msw/server';
import { HorseFinder } from '../HorseFinder';
import { TrainingSheet } from '../TrainingSheet';
import { base, ok, renderWithClient, serveSheet, sheet } from './fixtures';

const sheetUrl = `${base}/api/v1/training-grounds/1`;
const assignmentsUrl = `${base}/api/v1/trainers/assignments`;
const failed = () => HttpResponse.json({ success: false }, { status: 500 });
const nameHeading = () => screen.findByRole('heading', { level: 2, name: 'Elegant Beauty' });
const tryAgain = () => screen.findByRole('button', { name: 'Try Again' });

/** Presses Try Again from the keyboard, once the read can be answered. */
async function tryAgainWorks() {
  const button = await tryAgain();
  serveSheet(() => sheet());
  act(() => button.focus());
  await userEvent.keyboard('{Enter}');
}

describe('keyboard focus after Try Again', () => {
  it('goes to the name of a horse that could not be read, and now can', async () => {
    serveSheet(() => sheet());
    server.use(http.get(sheetUrl, failed));
    renderWithClient(<TrainingSheet horseId={1} />);
    await tryAgainWorks();
    await waitFor(async () => expect(await nameHeading()).toHaveFocus());
  });

  it('goes to the name when the horse, already open, is read again', async () => {
    serveSheet(() => sheet());
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    await nameHeading();
    server.use(http.get(sheetUrl, failed));
    await act(() => client.invalidateQueries({ queryKey: ['training', 'grounds'] }));
    await tryAgainWorks();
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(await nameHeading()).toHaveFocus();
  });

  it('goes to the name when the trainer’s fee is read', async () => {
    serveSheet(() => sheet());
    server.use(http.get(assignmentsUrl, failed));
    renderWithClient(<TrainingSheet horseId={1} />);
    await tryAgainWorks();
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(await nameHeading()).toHaveFocus();
  });

  it('stays on Try Again when that read fails too', async () => {
    serveSheet(() => sheet());
    let reads = 0;
    server.use(
      http.get(assignmentsUrl, () => {
        reads += 1;
        return failed();
      })
    );
    const { client } = renderWithClient(<TrainingSheet horseId={1} />);
    const button = await tryAgain();
    act(() => button.focus());
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(reads).toBe(2));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(await tryAgain()).toHaveFocus();
  });

  it('stays where the player went meanwhile', async () => {
    serveSheet(() => sheet());
    let answer = () => {};
    server.use(http.get(assignmentsUrl, failed));
    renderWithClient(<TrainingSheet horseId={1} />);
    const button = await tryAgain();
    serveSheet(() => sheet());
    server.use(
      http.get(assignmentsUrl, async () => {
        await new Promise<void>((resolve) => (answer = resolve));
        return ok([{ id: 7, horseId: 1, isActive: true, trainerSessionRate: 400 }]);
      })
    );
    await userEvent.click(button);
    const link = within(await nameHeading()).getByRole('link');
    act(() => link.focus());
    act(() => answer());
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(link).toHaveFocus();
  });
});

describe('words of the sheet and the list', () => {
  it('a next date that is no date is not drawn as one', async () => {
    serveSheet(() =>
      sheet({ group: 'trained', reasonKind: 'trained', nextEligibleAt: 'not-a-date' })
    );
    renderWithClient(<TrainingSheet horseId={1} />);
    await nameHeading();
    expect(screen.getByText('Date unavailable')).toBeInTheDocument();
    expect(screen.queryByText(/invalid date/i)).toBeNull();
  });

  it('a high standing is printed in full, with no ceiling beside it', async () => {
    serveSheet(() =>
      sheet({ shows: [], disciplines: [{ name: 'Dressage', standing: 12345, level: 100 }] })
    );
    renderWithClient(<TrainingSheet horseId={1} />);
    await nameHeading();
    const row = screen.getByText('Dressage').closest('li')!;
    expect(row.textContent).toMatch(/12,?345/);
    expect(row.textContent).not.toMatch(/\/ ?\d/);
    expect(within(row).queryByRole('progressbar')).toBeNull();
  });

  it('a horse of one is "1 year", also in the list', async () => {
    const { horse } = sheet();
    serveSheet(() => sheet({ horse: { ...horse, ageYears: 1 }, group: 'ineligible' }));
    server.use(
      http.get(`${base}/api/v1/training-grounds`, () =>
        ok({
          counts: { ready: 0, trained: 0, noTrainer: 0, ineligible: 1 },
          total: 1,
          page: 1,
          totalPages: 1,
          horses: [
            {
              ...horse,
              ageYears: 1,
              reason: 'Under 3',
              reasonKind: 'underAge',
              nextEligibleAt: null,
              entered: [],
            },
          ],
        })
      )
    );
    renderWithClient(
      <>
        <HorseFinder group="ineligible" onGroupChange={() => {}} selectedId={1} onPick={() => {}} />
        <TrainingSheet horseId={1} />
      </>
    );
    expect(await screen.findByText('American Saddlebred · 1 year')).toBeInTheDocument();
    expect(await screen.findByText('American Saddlebred · 1 yr')).toBeInTheDocument();
  });
});
