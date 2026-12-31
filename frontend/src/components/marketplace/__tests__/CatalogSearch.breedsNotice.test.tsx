/** The breeds notice lies over the page, so it can be put away (Equoria-aqxv4.7). */
import { expect, it } from 'vitest';
import { screen } from '@testing-library/react';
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
