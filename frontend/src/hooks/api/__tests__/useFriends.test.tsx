/** A block ends a friendship on the server, so it also refreshes the lists on the page (korit.2). */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { friendsServer, friendsUrl } from '@/components/community/__tests__/friendsServer';
import { useFriends } from '../useFriends';
import { useClearPlayerBlock, useSetPlayerBlock } from '../usePlayerBlocks';

describe('useFriends', () => {
  it.each(['block', 'unblock'])('reads the lists again after a %s', async (change) => {
    server.use(
      ...friendsServer({ friends: [{ username: 'Star', since: '2026-12-05T17:00:00.000Z' }] })
        .handlers
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () => ({ friends: useFriends(), block: useSetPlayerBlock(), clear: useClearPlayerBlock() }),
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      }
    );
    await waitFor(() => expect(result.current.friends.data?.friends).toHaveLength(1));
    server.use(
      http.get(friendsUrl, () =>
        HttpResponse.json({ success: true, data: { friends: [], received: [], sent: [] } })
      )
    );

    act(() => {
      if (change === 'block') result.current.block.mutate({ userId: 'u-star', kind: 'block' });
      else result.current.clear.mutate('u-star');
    });

    await waitFor(() => expect(result.current.friends.data?.friends).toEqual([]));
  });
});
