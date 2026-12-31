/**
 * One press, one answer for stud requests (Equoria-4ixyu.4): Accept, Reject and Withdraw of one
 * request send once until the server has answered, however fast the second press comes and also
 * after the list is closed and opened again. Other requests are not held up.
 *
 * Real BreedingRequests and RequestAnswer, real hooks and apiClient; MSW at the HTTP boundary.
 */

import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import BreedingRequests from '../BreedingRequests';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const request = (id: number, dam: string) => ({
  id,
  status: 'PENDING',
  fee: 500,
  createdAt: new Date().toISOString(),
  resolvedAt: null,
  declineReason: null,
  sire: { id: 5, name: 'Thunder Orchard' },
  dam: { id: id + 36, name: dam },
  counterparty: { username: 'Maple Run' },
});

/** Answers held at the server until the test lets them go, so none lands between two presses. */
const held: Array<() => void> = [];
const letAllGo = () => act(async () => held.splice(0).forEach((go) => go()));
afterEach(() => {
  held.splice(0).forEach((go) => go());
});

/** The list of requests and their answers; `sent` is every answer the server received. */
function serveRequests(requests = [request(41, 'Wren')], refusals = 0) {
  const sent: string[] = [];
  let toRefuse = refusals;
  server.use(
    http.get(`${base}/api/v1/studs/requests`, () =>
      HttpResponse.json({ success: true, data: { requests } })
    ),
    http.post(`${base}/api/v1/studs/requests/:id/:answer`, async ({ params }) => {
      sent.push(`${params.id} ${params.answer}`);
      await new Promise<void>((go) => held.push(go));
      if (toRefuse > 0) {
        toRefuse -= 1;
        return HttpResponse.json({ success: false, message: 'Not now.' }, { status: 500 });
      }
      return HttpResponse.json({ success: true, data: { requestId: Number(params.id) } });
    })
  );
  return sent;
}

function renderRequests(sides: Array<'stallion' | 'mare'> = ['stallion']) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        {sides.map((side) => (
          <div key={side} data-testid={side}>
            <BreedingRequests side={side} horseId={5} horseName="Thunder Orchard" />
          </div>
        ))}
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const toggle = (side = 'stallion') =>
  fireEvent.click(
    within(screen.getByTestId(side)).getByRole('button', { name: 'Breeding requests' })
  );

/** Presses in one tick: the page is not drawn again between them. */
const pressAll = (...buttons: HTMLElement[]) =>
  act(async () => {
    buttons.forEach((button) => fireEvent.click(button));
  });

const accept = (dam = 'Wren') => screen.findByRole('button', { name: `Accept ${dam} (500 EQ)` });
const reject = () => screen.getByRole('button', { name: 'Reject' });
const withdraw = () => screen.findByRole('button', { name: /^Withdraw/ });

const inFoal = 'Wren is in foal to Thunder Orchard. Maple Run has been told.';

describe('one press, one answer for a stud request (Equoria-4ixyu.4)', () => {
  it('Accept twice in one tick sends one answer and says she is in foal', async () => {
    const sent = serveRequests();
    renderRequests();
    toggle();
    const button = await accept();

    await pressAll(button, button);

    await waitFor(() => expect(held).toHaveLength(1));
    await letAllGo();
    expect(await screen.findByText(inFoal)).toBeInTheDocument();
    expect(sent).toEqual(['41 approve']);
  });

  it('Accept then Reject in one tick sends only the Accept', async () => {
    const sent = serveRequests();
    renderRequests();
    toggle();
    const button = await accept();

    await pressAll(button, reject());

    await waitFor(() => expect(held).toHaveLength(1));
    await letAllGo();
    expect(await screen.findByText(inFoal)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(sent).toEqual(['41 approve']);
  });

  it('Withdraw twice in one tick sends one answer and shows no refusal', async () => {
    const sent = serveRequests();
    renderRequests(['mare']);
    toggle('mare');
    const button = await withdraw();

    await pressAll(button, button);

    await waitFor(() => expect(held).toHaveLength(1));
    await letAllGo();
    await waitFor(async () => expect(await withdraw()).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(sent).toEqual(['41 cancel']);
  });

  it('an Accept still running holds up Withdraw of the same request', async () => {
    const sent = serveRequests();
    renderRequests(['stallion', 'mare']);
    toggle('stallion');
    toggle('mare');
    const first = await accept();
    const second = await withdraw();

    await pressAll(first, second);

    await waitFor(() => expect(held).toHaveLength(1));
    await letAllGo();
    expect(await screen.findByText(inFoal)).toBeInTheDocument();
    expect(sent).toEqual(['41 approve']);
  });

  it('closed and opened again while Reject runs: still busy, and nothing more is sent', async () => {
    const sent = serveRequests();
    renderRequests();
    toggle();
    await accept();
    await pressAll(reject());
    await waitFor(() => expect(held).toHaveLength(1));

    toggle();
    toggle();

    const again = await accept();
    expect(again).toBeDisabled();
    expect(again).not.toHaveAttribute('aria-busy');
    expect(reject()).toBeDisabled();
    expect(reject()).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Sending your answer…')).toBeInTheDocument();
    await letAllGo();
    await waitFor(() => expect(reject()).toBeEnabled());
    expect(sent).toEqual(['41 reject']);
  });

  it('closed and opened again while Withdraw runs: still busy', async () => {
    const sent = serveRequests();
    renderRequests(['mare']);
    toggle('mare');
    await pressAll(await withdraw());
    await waitFor(() => expect(held).toHaveLength(1));

    toggle('mare');
    toggle('mare');

    const again = await withdraw();
    expect(again).toBeDisabled();
    expect(again).toHaveAttribute('aria-busy', 'true');
    expect(again).toHaveTextContent('Withdrawing…');
    await letAllGo();
    await waitFor(() => expect(again).toBeEnabled());
    expect(sent).toEqual(['41 cancel']);
  });

  it('two different requests both go', async () => {
    const sent = serveRequests([request(41, 'Wren'), request(42, 'Bramble')]);
    renderRequests();
    toggle();

    await pressAll(await accept('Wren'), await accept('Bramble'));

    await waitFor(() => expect(held).toHaveLength(2));
    await letAllGo();
    expect(await screen.findByText(inFoal)).toBeInTheDocument();
    expect([...sent].sort()).toEqual(['41 approve', '42 approve']);
  });

  it('after a refusal the next press goes', async () => {
    const sent = serveRequests([request(41, 'Wren')], 1);
    renderRequests();
    toggle();
    await pressAll(await accept());
    await waitFor(() => expect(held).toHaveLength(1));
    await letAllGo();
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    await pressAll(await accept());

    await waitFor(() => expect(held).toHaveLength(1));
    await letAllGo();
    expect(await screen.findByText(inFoal)).toBeInTheDocument();
    expect(sent).toEqual(['41 approve', '41 approve']);
  });
});
