/**
 * The game's router, and what a player sees when a pressed link gets no answer
 * (Equoria-sne4j).
 *
 * It moves as react-router's BrowserRouter does: in a React transition, so that the page
 * she is on stays while the next page's code is still out. BrowserRouter tells nobody of
 * that wait, and a link whose page hangs would say nothing for ever. This one also keeps,
 * at once, where she is going.
 */
import {
  createContext,
  startTransition,
  Suspense,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  Router,
  UNSAFE_createBrowserHistory as createBrowserHistory,
  useLocation,
} from 'react-router';
import GallopingLoader from '@/components/ui/GallopingLoader';
import { SlowPage, startWait } from '@/components/ui/SlowPage';

/** `move` counts the addresses she has asked for; the same link pressed again is none. */
const GoingTo = createContext({ pathname: '', move: 0 });

export function GameRouter({ children }: { children: ReactNode }) {
  const [history] = useState(() => createBrowserHistory({ v5Compat: true }));
  const [shown, setShown] = useState({ action: history.action, location: history.location });
  const [goingTo, setGoingTo] = useState({ pathname: history.location.pathname, move: 0 });

  useLayoutEffect(
    () =>
      history.listen(({ action, location }) => {
        const { pathname } = location;
        setGoingTo((was) => (was.pathname === pathname ? was : { pathname, move: was.move + 1 }));
        startTransition(() => setShown({ action, location }));
      }),
    [history]
  );

  return (
    <GoingTo.Provider value={goingTo}>
      <Router navigator={history} location={shown.location} navigationType={shown.action}>
        {children}
      </Router>
    </GoingTo.Provider>
  );
}

/**
 * Around the pages, whose code comes when they are wanted. A move that takes too long puts
 * the slow-page card in place of the old page: over it, a menu or dialog left open there
 * would take the keys. With the old page gone, React goes on to the new one, whose own wait
 * keeps the card up.
 */
export function GamePages({ children }: { children: ReactNode }) {
  const { pathname, move } = useContext(GoingTo);
  const isMoving = useLocation().pathname !== pathname;
  const [slowMove, setSlowMove] = useState(0);
  useEffect(
    () => (isMoving ? startWait(() => setSlowMove(move), { isNew: true }) : undefined),
    [isMoving, move]
  );
  if (isMoving && slowMove === move) return <SlowPage />;
  return <Suspense fallback={<GallopingLoader />}>{children}</Suspense>;
}
