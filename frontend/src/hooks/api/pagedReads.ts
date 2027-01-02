/**
 * What a list read a page at a time needs beside its infinite query (Equoria-1g867): reads that
 * do not cancel each other, the last failure to read again what is shown, and a way to take
 * everything away once it is gone. The thread page and a club's members use it.
 */

import { useEffect, useState } from 'react';
import {
  hashKey,
  useQueryClient,
  type QueryClient,
  type QueryFilters,
  type QueryKey,
  type RefetchOptions,
} from '@tanstack/react-query';

/** What was read is gone: its pages go too, in every query `filters` finds, until a read succeeds. */
export function dropPages(client: QueryClient, filters: QueryFilters, error: Error) {
  for (const query of client.getQueryCache().findAll(filters)) {
    query.setState({ data: undefined, dataUpdatedAt: 0, status: 'error', error });
  }
}

/** Why pages already loaded could not be read again; `count` is new with each failure. */
interface RereadFailure {
  error: unknown;
  count: number;
}

/**
 * The last failure to read the whole query again, until that succeeds. The query's own error
 * does not last as long: a page read on after it replaces it, with the old pages still there.
 */
function useRereadFailure(queryKey: QueryKey): RereadFailure | null {
  const client = useQueryClient();
  const hash = hashKey(queryKey);
  const [last, setLast] = useState<{ hash: string; failure: RereadFailure | null } | null>(null);
  useEffect(
    () =>
      client.getQueryCache().subscribe((event) => {
        if (event.type !== 'updated' || event.query.queryHash !== hash) return;
        const { fetchMeta, error, errorUpdateCount: count } = event.query.state;
        if (fetchMeta?.fetchMore) return;
        if (event.action.type === 'success') setLast(null);
        if (event.action.type === 'error') setLast({ hash, failure: { error, count } });
      }),
    [client, hash]
  );
  return last?.hash === hash ? last.failure : null;
}

type Way = 'later' | 'earlier';

/** `query` is the infinite query of `queryKey`, as its hook gave it. */
export function usePagedReads(
  query: { refetch: (_options?: RefetchOptions) => Promise<unknown> },
  queryKey: QueryKey
) {
  const client = useQueryClient();
  const rereadFailure = useRereadFailure(queryKey);
  const [waiting, setWaiting] = useState<Way | null>(null);

  /** Reading on would cancel a read of the pages already shown: each one that is running ends first. */
  const readOn = (way: Way, load: () => Promise<unknown>) => async () => {
    const read = client.getQueryCache().find({ queryKey });
    if (!read) return;
    const isRereading = () => read.state.fetchStatus !== 'idle' && !read.state.fetchMeta?.fetchMore;
    if (isRereading()) {
      setWaiting(way);
      // Another one can take its place meanwhile, as after a second block.
      while (read.isActive() && isRereading()) {
        await query.refetch({ cancelRefetch: false });
      }
      setWaiting(null);
      // The player left, or what was read is gone.
      if (!read.isActive() || !read.state.data) return;
    }
    const mayBeOld = read.state.isInvalidated;
    await load();
    // The library takes the new page for a read of them all: the older pages are still to be read.
    if (mayBeOld) read.invalidate();
  };

  return {
    /** Also holds why a first load failed: it means old pages only while some are shown. */
    rereadFailure,
    /** The way whose button was pressed and waits for a read that is still running. */
    waiting,
    readOn,
  };
}
