/**
 * The one check for a page the browser kept whole and brings back
 * (Equoria-qzsgh). Renders nothing; App mounts it once, for every page.
 *
 * If her sign-in ended, or another player signed in, everything on the page is
 * hidden before the browser draws it and the page is loaded again for whoever is
 * signed in now. It stays hidden until then, however slow the connection is.
 *
 * So is a page that was left before it knew its player and still waits for an
 * answer, unless the player who opened it is still signed in (lib/keptPage.ts).
 *
 * And so is every page while a log-out has not ended (Equoria-vsjlv).
 *
 * If she is still the one signed in, the page is left exactly as it is, and the
 * server is asked too. A refused sign-in ends the session as on any other page
 * (lib/queryClient.ts); a lost connection or a busy server changes nothing.
 */

import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import type { User } from '@/hooks/useAuth';
import { isAnotherPlayersPage, pagePlayer } from '@/lib/keptPage';
import { pendingSignOut } from '@/lib/pendingSignOut';

export function KeptPageCheck(): null {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    const loadAgain = () => {
      document.documentElement.dataset.hidePage = 'true'; // index.css
      navigate(0);
    };
    const handlePageShow = async (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      const waiting = queryClient.isFetching() + queryClient.isMutating() > 0;
      if (isAnotherPlayersPage(waiting) || pendingSignOut() !== null) {
        loadAgain();
        return;
      }
      const player = pagePlayer();
      if (!player) return;
      await queryClient.refetchQueries({ queryKey: ['profile'] });
      const answered = queryClient.getQueryData<{ user?: User }>(['profile'])?.user?.id;
      if (answered && answered !== player) loadAgain();
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [navigate, queryClient]);

  // Apart from the above, which runs again when the address changes: a move
  // inside a page that is waiting to be loaded again must not show it.
  useEffect(() => () => void delete document.documentElement.dataset.hidePage, []);

  return null;
}
