/**
 * ClubsMore: the one quiet way to read on when a club list runs past a hundred
 * (Equoria-uob0o). A single secondary button that asks the server for the next
 * page by its cursor; if that read fails the clubs already shown stay put and
 * the failure is said in words beside the button, and so is a page dropped because the
 * list was read again (Equoria-ciene). Renders nothing on the last page.
 */

import React from 'react';
import { RefreshedListLine } from '@/components/common/RefreshedListLine';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state';
import type { IdsByPage } from '@/hooks/useFocusFirstNewEntry';
import { useShowMore } from '@/hooks/useShowMore';
import { userMessageFor } from '@/lib/http/userMessage';

export interface ClubsMoreProps {
  /** Wired from the list query: `hasNextPage`. */
  hasMore: boolean;
  /** Wired from the list query: `isFetchNextPageError`. */
  failed?: boolean;
  error?: unknown;
  pending: boolean;
  onMore: () => Promise<unknown>;
  /** The ids of the entries in each page loaded so far. */
  idsByPage: IdsByPage;
  /** The element whose children are the list's entries, with tabIndex -1 and data-entry-id. */
  listRef: React.RefObject<HTMLElement | null>;
  /** What the next page holds, e.g. "clubs" or "elections". */
  noun: string;
  testId: string;
}

export const ClubsMore: React.FC<ClubsMoreProps> = ({
  hasMore,
  failed,
  error,
  pending,
  onMore,
  idsByPage,
  listRef,
  noun,
  testId,
}) => {
  const [showMore, dropped] = useShowMore(listRef, ':scope > *', idsByPage);
  if (!hasMore && !failed) return null;
  return (
    <div className="mt-4 flex flex-col items-center gap-2" data-testid={testId}>
      {failed && (
        <InlineError message={`More ${noun} didn't load. ${userMessageFor(error).message}`} />
      )}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={(event) => showMore(event.currentTarget, onMore())}
        pending={pending}
        // The keyboard stays here while it loads and if it fails (Equoria-r4j5y).
        keepFocusWhilePending
      >
        {`Show more ${noun}`}
      </Button>
      {hasMore && <RefreshedListLine shown={dropped} />}
    </div>
  );
};
