/** The breeds notice lies over the page, so it can be put away (Equoria-aqxv4.7). */
import { expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { answerSearch, openCatalog } from './saleCatalogHarness';

it('is put away with its own button, and comes again when the next read fails', async () => {
  const user = userEvent.setup();
  answerSearch({ total: 200 });
  server.use(
    http.get('*/api/v1/breeds', () =>
      HttpResponse.json({ success: false, message: 'down' }, { status: 500 })
    )
  );
  const { client } = openCatalog();
  expect(await screen.findByRole('alert')).toHaveTextContent('The breeds could not be read.');
  await user.click(screen.getByRole('button', { name: 'Close this notice' }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Breed' })).toHaveFocus();

  // Another moment: two failures in one millisecond would be one.
  await new Promise((done) => setTimeout(done, 5));
  await client.refetchQueries({ predicate: ({ state }) => state.status === 'error' });
  expect(await screen.findByRole('alert')).toHaveTextContent('The breeds could not be read.');
});

it('keeps the keyboard while the breeds are read again, and hands it to the breed box', async () => {
  const user = userEvent.setup();
  answerSearch({ total: 200 });
  const down = () => HttpResponse.json({ success: false, message: 'down' }, { status: 500 });
  let answer: (response: Response) => void = () => {};
  const hold = () =>
    server.use(
      http.get(
        '*/api/v1/breeds',
        () =>
          new Promise<Response>((resolve) => {
            answer = resolve;
          })
      )
    );
  server.use(http.get('*/api/v1/breeds', down));
  openCatalog();
  const again = await screen.findByRole('button', { name: 'Read the breeds again' });
  const heard = screen.getByText('The breeds could not be read.', { selector: 'span' });

  hold();
  again.focus();
  await user.keyboard('{Enter}');
  await new Promise((done) => setTimeout(done, 50));
  expect(again).toHaveFocus();

  // It fails again: the same button, and words that are new to a screen reader.
  answer(down());
  await waitFor(() =>
    expect(screen.getByText('The breeds could not be read.', { selector: 'span' })).not.toBe(heard)
  );
  expect(again).toHaveFocus();

  hold();
  await user.keyboard('{Enter}');
  await new Promise((done) => setTimeout(done, 50));
  answer(HttpResponse.json({ success: true, data: [] }));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(screen.getByRole('combobox', { name: 'Breed' })).toHaveFocus();
});
