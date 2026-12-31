/** The breeds notice lies over the page, so it can be put away (Equoria-aqxv4.7). */
import { expect, it } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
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

/** The first read failed, and the one the player asked for is held. */
async function readAgainHeld() {
  const user = userEvent.setup();
  answerSearch({ total: 200 });
  server.use(
    http.get('*/api/v1/breeds', () =>
      HttpResponse.json({ success: false, message: 'down' }, { status: 500 })
    )
  );
  openCatalog();
  const again = await screen.findByRole('button', { name: 'Read the breeds again' });
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.get('*/api/v1/breeds', async () => {
      await held;
      return HttpResponse.json({ success: true, data: [{ id: 5, name: 'American Saddlebred' }] });
    })
  );
  await user.click(again);
  await new Promise((done) => setTimeout(done, 50));
  expect(screen.getByRole('alert')).toBeInTheDocument();
  return { user, release, again };
}

it('leaves the keyboard with a player who types a name while the breeds are read again', async () => {
  const { user, release } = await readAgainHeld();
  const find = screen.getByRole('textbox', { name: 'Horse name or number' });
  await user.type(find, 'Sto');
  let left = 0;
  find.addEventListener('blur', () => (left += 1));
  release();
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(find).toHaveFocus();
  // Nor for a moment: React would put it back, but a screen reader hears both.
  expect(left).toBe(0);
  await user.keyboard('rm');
  expect(find).toHaveValue('Storm');
});

it('is put away at once while the breeds are still being read again', async () => {
  const { user, release } = await readAgainHeld();
  await user.click(screen.getByRole('button', { name: 'Close this notice' }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  release();
  expect(await screen.findByRole('option', { name: 'American Saddlebred' })).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('shows that the breeds are being read again', async () => {
  const { release, again } = await readAgainHeld();
  expect(again).toHaveAttribute('aria-disabled', 'true');
  expect(again).toHaveAttribute('aria-busy', 'true');
  release();
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
});

it('asks once for two presses, also when the breeds had been read before', async () => {
  answerSearch({ total: 200 });
  const { client } = openCatalog();
  await screen.findByRole('option', { name: 'Arabian' });
  let reads = 0;
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.get('*/api/v1/breeds', async () => {
      reads += 1;
      if (reads > 1) await held;
      return HttpResponse.json({ success: false, message: 'down' }, { status: 500 });
    })
  );
  await act(() =>
    client.refetchQueries({ predicate: ({ queryKey }) => queryKey.includes('breeds') })
  );
  const again = await screen.findByRole('button', { name: 'Read the breeds again' });
  fireEvent.click(again);
  await waitFor(() => expect(reads).toBe(2));
  fireEvent.click(again);
  await act(() => new Promise((done) => setTimeout(done, 50)));
  release();
  await waitFor(() => expect(again).not.toHaveAttribute('aria-busy'));
  expect(reads).toBe(2);
});

it('hands the keyboard to the breed box when the breeds are read by themselves', async () => {
  answerSearch({ total: 200 });
  let isDown = true;
  server.use(
    http.get('*/api/v1/breeds', () =>
      isDown
        ? HttpResponse.json({ success: false, message: 'down' }, { status: 500 })
        : HttpResponse.json({ success: true, data: [{ id: 5, name: 'American Saddlebred' }] })
    )
  );
  openCatalog();
  (await screen.findByRole('button', { name: 'Read the breeds again' })).focus();
  isDown = false;
  // The player comes back to the browser's window.
  act(() => {
    window.dispatchEvent(new Event('visibilitychange'));
  });
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(screen.getByRole('combobox', { name: 'Breed' })).toHaveFocus();
});
