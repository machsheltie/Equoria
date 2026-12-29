/** The catalog's test harness leaves nothing running behind a test (Equoria-aqxv4.5). */
import { afterAll, describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { answerSearch, asked, openCatalog } from './saleCatalogHarness';

const retryWaitMs = 60_000;

describe('after a test that left a read and a retry waiting', () => {
  let client: ReturnType<typeof openCatalog>['client'];
  const started: string[] = [];
  const ended: string[] = [];
  const retryWaits = new Set<unknown>();

  const { setTimeout: setTimer, clearTimeout: clearTimer } = globalThis;

  afterAll(() => {
    server.events.removeAllListeners();
    Object.assign(globalThis, { setTimeout: setTimer, clearTimeout: clearTimer });
  });

  it('leaves a read unanswered', async () => {
    server.events.on('request:start', ({ requestId }) => void started.push(requestId));
    server.events.on('request:end', ({ requestId }) => void ended.push(requestId));
    answerSearch(() => new Promise<never>(() => undefined));
    ({ client } = openCatalog());
    await waitFor(() => expect(asked).toHaveLength(1));
  });

  it('has answered that read and emptied its client', async () => {
    await waitFor(() => expect(ended).toHaveLength(started.length));
    expect(client.getQueryCache().getAll()).toHaveLength(0);
  });

  it('leaves a retry waiting', async () => {
    // Plain functions, not spies: the testing library takes a spied timer for a fake one.
    globalThis.setTimeout = ((run: () => void, ms?: number) => {
      const id = setTimer(run, ms);
      if (ms === retryWaitMs) retryWaits.add(id);
      return id;
    }) as typeof setTimeout;
    globalThis.clearTimeout = ((id?: ReturnType<typeof setTimeout>) => {
      retryWaits.delete(id);
      clearTimer(id);
    }) as typeof clearTimeout;
    answerSearch();
    server.use(http.get('*/api/v1/marketplace/search', () => HttpResponse.error()));
    openCatalog('', { retry: 1, retryDelay: retryWaitMs });
    await screen.findByRole('alert');
    await waitFor(() => expect(retryWaits.size).toBe(1));
  });

  it('has no retry timer left', () => {
    expect(retryWaits.size).toBe(0);
  });
});
