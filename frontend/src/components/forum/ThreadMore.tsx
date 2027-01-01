/**
 * ThreadMore: the button that reads on in a thread, either way (Equoria-1g867). "Show more
 * replies" is under the last post loaded and "Show earlier replies" above the first. A page that
 * fails is said in words beside its button, and the posts already shown stay. Renders nothing
 * when there is nothing more that way.
 */

import React, { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state';
import { useFocusFirstNewEntry, type IdsByPage } from '@/hooks/useFocusFirstNewEntry';
import { userMessageFor } from '@/lib/http/userMessage';

const entries = ':scope > [data-entry-id]';
const words = {
  later: { button: 'Show more replies', failed: "More replies didn't load." },
  earlier: { button: 'Show earlier replies', failed: "Earlier replies didn't load." },
};

export interface ThreadMoreProps {
  direction: keyof typeof words;
  hasMore: boolean;
  /** Why the last page asked for this way failed; null when it did not. */
  error: unknown;
  pending: boolean;
  onMore: () => Promise<unknown>;
  /** The ids of the posts in each page loaded so far, in reading order. */
  idsByPage: IdsByPage;
  /** The element whose children are the posts, with tabIndex -1 and data-entry-id. */
  listRef: React.RefObject<HTMLElement | null>;
}

export function ThreadMore({
  direction,
  hasMore,
  error,
  pending,
  onMore,
  idsByPage,
  listRef,
}: ThreadMoreProps) {
  // The button can go without bringing a post (the rest were removed meanwhile): the post it
  // stood beside takes the keyboard's place.
  const neighbor = useMemo(
    () => ({
      get current() {
        const posts = listRef.current?.querySelectorAll<HTMLElement>(entries);
        return posts?.[direction === 'later' ? posts.length - 1 : 0] ?? null;
      },
    }),
    [direction, listRef]
  );
  const keepPlace = useFocusFirstNewEntry(
    listRef,
    entries,
    // It looks for a new page at the end, and an earlier one comes at the front.
    direction === 'later' ? idsByPage : [...idsByPage].reverse(),
    neighbor
  );
  if (!hasMore && !error) return null;
  return (
    <div className="my-4 flex flex-col items-center gap-2">
      {Boolean(error) && (
        <InlineError message={`${words[direction].failed} ${userMessageFor(error).message}`} />
      )}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={(event) => keepPlace(event.currentTarget, onMore())}
        pending={pending}
        // The keyboard stays here while it loads and if it fails (Equoria-r4j5y).
        keepFocusWhilePending
      >
        {words[direction].button}
      </Button>
    </div>
  );
}
