/**
 * What a wait for a page turns into when it goes on too long (Equoria-f0wo0). The
 * waiting screen is the night sky and a small word, which is no place to leave a
 * player when a server has gone quiet: it says so and offers Try Again. The wait goes
 * on underneath, so a page that comes after all still takes this card's place.
 *
 * index.html says the same in the same words for a game that never starts at all.
 */
import { useEffect, useState } from 'react';
import { ErrorState } from '@/components/ui/state/ErrorState';

/** As long as index.html waits before it says the same. */
const slowPageMs = 15_000;

/** True once the component that asks has been waiting too long. */
export function useIsSlow(): boolean {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setIsSlow(true), slowPageMs);
    return () => window.clearTimeout(timer);
  }, []);
  return isSlow;
}

export function SlowPage() {
  return (
    <ErrorState
      severity="page"
      title="This page is taking too long"
      message="The stable has not answered. You can try again, or wait a little longer."
      retry={{ label: 'Try Again', onClick: () => window.location.reload() }}
    />
  );
}
