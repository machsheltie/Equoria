/**
 * The horse page when a stud save fails and the horse cannot be read again either
 * (Equoria-aqxv4.6): a page that holds him stays up, with what was typed. A later read
 * that answers he is not hers is still believed.
 *
 * The real HorseDetailPage at /horses/:id. MSW at the HTTP boundary only.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import HorseDetailPage from '../../HorseDetailPage';

const stallion = {
  id: 5,
  name: 'Thunder Orchard',
  breed: 'Friesian',
  breedId: 4,
  sex: 'Stallion',
  age: 7,
  dateOfBirth: '2020-03-15',
  healthStatus: 'Excellent',
  disciplineScores: {},
  studStatus: 'At Private Stud',
  studFee: 500,
};

/** Her stallion's page on its Stud / Sale tab, held, with the reads then going as `later`. */
async function openStudTab(saveAnswer: () => Response, later: () => Response) {
  let isSaveSent = false;
  let readsAfterSave = 0;
  const horse = () => HttpResponse.json({ success: true, data: stallion });
  server.use(
    http.get('*/api/v1/horses/5', () => {
      if (!isSaveSent) return horse();
      readsAfterSave += 1;
      return later();
    }),
    http.post('*/api/v1/horses/5/stud-listing', () => {
      isSaveSent = true;
      return saveAnswer();
    })
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={['/horses/5']}>
          <Routes>
            <Route path="/horses/:id" element={<HorseDetailPage />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  const user = userEvent.setup();
  await screen.findByRole('heading', { name: 'Thunder Orchard' });
  await user.click(screen.getByRole('tab', { name: 'Stud / Sale' }));
  const fee = await screen.findByLabelText('Stud fee (EQ)');
  await user.clear(fee);
  await user.type(fee, '600');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  const settled = async () => {
    await waitFor(() => expect(readsAfterSave).toBeGreaterThan(0));
    await waitFor(() => expect(client.isFetching()).toBe(0));
  };
  return { client, settled };
}

describe('the horse page after a stud save, when the horse cannot be read again', () => {
  it.each([
    [
      'the answer was lost',
      () => HttpResponse.error(),
      "Can't reach the stable. Check your connection and try again.",
    ],
    [
      'the server failed',
      () => HttpResponse.json({ success: false, message: 'RAW' }, { status: 500 }),
      'Something went wrong on our end. Try again in a moment.',
    ],
  ])('stays up with what was typed when %s', async (_how, saveAnswer, words) => {
    const page = await openStudTab(saveAnswer, () => HttpResponse.error());
    await page.settled();
    expect(screen.queryByText('Error Loading Horse')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Thunder Orchard' })).toBeInTheDocument();
    expect(screen.getByLabelText('Stud fee (EQ)')).toHaveValue(600);
    expect(screen.getByText(words)).toBeInTheDocument();
  });

  it('does not keep a horse the server no longer knows as hers', async () => {
    const gone = () =>
      HttpResponse.json({ success: false, message: 'Horse not found' }, { status: 404 });
    server.use(http.get('*/api/v1/horses/5/visit', gone));
    const page = await openStudTab(() => HttpResponse.error(), gone);
    await page.settled();
    expect(await screen.findByText('Horse Not Found')).toBeInTheDocument();
    expect(screen.queryByLabelText('Stud fee (EQ)')).not.toBeInTheDocument();
  });

  it.each([
    ['the server fails', () => HttpResponse.json({ success: false }, { status: 500 })],
    ['the connection fails', () => HttpResponse.error()],
  ])(
    'does not give a horse that is no longer hers back when %s, only a good read does',
    async (_how, fail) => {
      const gone = () =>
        HttpResponse.json({ success: false, message: 'Horse not found' }, { status: 404 });
      server.use(http.get('*/api/v1/horses/5/visit', gone));
      let later = gone;
      const page = await openStudTab(
        () => HttpResponse.error(),
        () => later()
      );
      await page.settled();
      expect(await screen.findByText('Horse Not Found')).toBeInTheDocument();

      later = fail;
      // Twice: the failure must not count as the last word the second time either.
      for (let read = 0; read < 2; read += 1) {
        await act(() => page.client.refetchQueries({ queryKey: ['horses', 5], exact: true }));
        expect(await screen.findByText('Error Loading Horse')).toBeInTheDocument();
        expect(screen.queryByLabelText('Stud fee (EQ)')).not.toBeInTheDocument();
        expect(screen.queryByRole('tab', { name: 'Stud / Sale' })).not.toBeInTheDocument();
      }

      later = () => HttpResponse.json({ success: true, data: stallion });
      await act(() => page.client.refetchQueries({ queryKey: ['horses', 5], exact: true }));
      expect(await screen.findByRole('tab', { name: 'Stud / Sale' })).toBeInTheDocument();
    }
  );
});
