/**
 * StableRedirect — /stable, the stable page's address before it moved to `/`
 * (Equoria-7ho8q.6.9). Old links and bookmarks go on with everything in them.
 *
 * The page does not show what another player left in this tab's history, but it looks
 * for that only on Back, and this arrives as a new entry. So the look is taken here,
 * and somebody else's entry leads to the plain page.
 */
import { Navigate, useLocation, useNavigationType } from 'react-router';
import { isForeign } from '@/hooks/useRosterView';
import { rosterOwner } from '@/lib/rosterPlace';

const StableRedirect = () => {
  const location = useLocation();
  const arrivedBy = useNavigationType();
  if (isForeign(location, arrivedBy, rosterOwner())) return <Navigate to="/" replace />;
  const { search, hash, state } = location;
  return (
    <Navigate
      to={{ pathname: '/', search, hash }}
      replace
      // Back and a refresh put the scroll place back, as they do on the page itself.
      state={arrivedBy === 'POP' ? { ...state, rosterReturn: true } : state}
    />
  );
};

export default StableRedirect;
