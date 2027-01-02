/**
 * The friends register on Player Search (Equoria-korit.2): the visitors' book by the stable door.
 * Names signed one under another on one ruled page: who waits for your answer, your friends, and
 * whom you asked. Only you see it.
 *
 * A line stays where it is until the server has answered. Then the names close up, focus goes to
 * the next name (or the heading, when none is left), and a quiet line says what happened. A line
 * that a later read takes away hands the focus on the same way; when its whole part goes with
 * it, the heading takes it.
 */

import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { LoadingRegion, Skeleton } from '@/components/ui/state';
import { useFriends } from '@/hooks/api/useFriends';
import { cn } from '@/lib/utils';
import { ignoreHeldEnter } from '@/lib/utils/ignoreHeldEnter';
import type { FriendAction } from '@/lib/api/friends';
import { FriendActions } from './FriendActions';
import { doneWords, friendDay } from './friendWords';
import '@/styles/friends.css';

interface Entry {
  username: string;
  /** The date beside the name, in words. */
  when: string;
}

interface EntryLineProps {
  entry: Entry;
  offers: FriendAction[];
  changedAt: React.RefObject<number>;
  onDone: (_words: string) => void;
  heading: React.RefObject<HTMLHeadingElement | null>;
  /** Set when the focus was on a line that is going. */
  handedOn: React.RefObject<boolean>;
}

function EntryLine({ entry, offers, changedAt, onDone, heading, handedOn }: EntryLineProps) {
  const { username, when } = entry;
  const line = useRef<HTMLLIElement>(null);
  const name = useRef<HTMLAnchorElement>(null);

  // The focus leaves a line that is going, if it was on it.
  const handOn = (going: HTMLLIElement | null) => {
    if (!going?.contains(document.activeElement)) return;
    handedOn.current = true;
    const next = going.nextElementSibling ?? going.previousElementSibling;
    // Without scrolling: the lines close up, so the next name comes to where the player is.
    (next?.querySelector('a') ?? heading.current)?.focus({ preventScroll: true });
  };
  const handOnAsItGoes = useRef(handOn);
  handOnAsItGoes.current = handOn;

  // A read can also take a line away, such as a request that turned out to be gone. A layout
  // effect ends while its line is still on the page, so the focus is still there to be moved.
  useLayoutEffect(() => {
    const going = line.current;
    return () => handOnAsItGoes.current(going);
  }, []);

  const leave = (action: FriendAction) => {
    handOn(line.current);
    onDone(doneWords[action](username));
  };

  return (
    <li
      ref={line}
      className={cn(
        'friends-register__line',
        offers.length > 1 && 'friends-register__line--answer'
      )}
    >
      <p className="friends-register__entry">
        <Link
          ref={name}
          to={`/players/${encodeURIComponent(username)}`}
          className="friends-register__name"
          // The focus comes here from a line that has gone, maybe with Enter still held down.
          onKeyDown={ignoreHeldEnter}
        >
          {username}
        </Link>
        <span className="friends-register__when">{when}</span>
      </p>
      <FriendActions
        username={username}
        offers={offers}
        changedAt={changedAt}
        onDone={leave}
        fallback={name}
      />
    </li>
  );
}

export function FriendsRegister() {
  const { data, isError, refetch } = useFriends();
  const [happened, setHappened] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const changedAt = useRef(-Infinity);
  const handedOn = useRef(false);

  // The next name may be going in the same read, as when a whole part goes. The focus is then
  // on the page body, and the heading takes it.
  useLayoutEffect(() => {
    if (handedOn.current && document.activeElement === document.body) {
      heading.current?.focus({ preventScroll: true });
    }
    handedOn.current = false;
  });

  const lines = (entries: Entry[], offers: FriendAction[]) => (
    <ul className="friends-register__lines">
      {entries.map((entry) => (
        <EntryLine
          key={entry.username}
          entry={entry}
          offers={offers}
          changedAt={changedAt}
          onDone={setHappened}
          heading={heading}
          handedOn={handedOn}
        />
      ))}
    </ul>
  );
  const asked = (requests: { username: string; askedAt: string }[]) =>
    requests.map(({ username, askedAt }) => ({ username, when: `Asked ${friendDay(askedAt)}` }));

  const nobody = data && data.friends.length + data.received.length + data.sent.length === 0;

  return (
    <div className="friends-register" data-testid="friends-register">
      <p className="friends-register__happened" role="status">
        {happened}
      </p>

      {data && data.received.length > 0 && (
        <section className="friends-register__part" aria-labelledby="friends-received-heading">
          <h2 id="friends-received-heading" className="friends-register__heading">
            Waiting for your answer
          </h2>
          {lines(asked(data.received), ['accept', 'decline'])}
        </section>
      )}

      <section className="friends-register__part" aria-labelledby="friends-heading">
        <h2 ref={heading} id="friends-heading" className="friends-register__heading" tabIndex={-1}>
          Friends
        </h2>
        {data === undefined && !isError && (
          <LoadingRegion label="Loading your friends" className="friends-register__loading">
            {[0, 1, 2].map((row) => (
              <div key={row} className="friends-register__line">
                <Skeleton.Line className="friends-register__blank" />
              </div>
            ))}
          </LoadingRegion>
        )}
        {data === undefined && isError && (
          <div className="friends-register__failed">
            <p role="alert">Your friends list could not be loaded.</p>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                heading.current?.focus();
                void refetch();
              }}
            >
              Try Again
            </Button>
          </div>
        )}
        {data && data.friends.length === 0 && (
          <p className="friends-register__empty">
            {nobody
              ? 'No names here yet. Find a player above and ask from their profile.'
              : 'No names here yet.'}
          </p>
        )}
        {data &&
          data.friends.length > 0 &&
          lines(
            data.friends.map(({ username, since }) => ({
              username,
              when: `since ${friendDay(since)}`,
            })),
            ['remove']
          )}
      </section>

      {data && data.sent.length > 0 && (
        <section className="friends-register__part" aria-labelledby="friends-sent-heading">
          <h2 id="friends-sent-heading" className="friends-register__heading">
            You asked
          </h2>
          {lines(asked(data.sent), ['withdraw'])}
        </section>
      )}
    </div>
  );
}
