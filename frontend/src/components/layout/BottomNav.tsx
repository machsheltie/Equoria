/**
 * BottomNav — persistent 5-realm Moonlit Stable Hardware bottom ribbon
 * (Equoria-rouwz / codex2.png §7–§9, owner ruling BF-02-FINAL).
 *
 * Replaces the legacy desktop SidebarNav and renders across BOTH desktop and
 * mobile viewports: HOME, WORLD, COMMUNITY, MARKETPLACE (compact "Market" on
 * narrow phone screens per codex2.png §9), and COMPETE. Clicking any realm
 * medallion toggles its directly attached submenu tray above the ribbon.
 */

import { useLocation } from 'react-router';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/utils';
import '@/styles/navigation.css';
import { currentRealmId, navRealms, type NavRealmId } from './navItems';

interface BottomNavProps {
  /** The realm whose attached submenu is open, if any. */
  openRealm: NavRealmId | null;
  /** Open (or, when already open, close) a realm's attached submenu. */
  onRealmClick: (realm: NavRealmId | null) => void;
}

export function BottomNav({ openRealm, onRealmClick }: BottomNavProps) {
  const location = useLocation();
  const here = currentRealmId(location.pathname, location.search);
  const isCompactPhone = useMediaQuery('(max-width: 639px)');

  return (
    <div className="equoria-bottom-ribbon-wrap">
      <nav
        data-testid="bottom-nav"
        aria-label="Primary navigation"
        className={cn(
          'equoria-bottom-ribbon',
          // Equoria-o5hub.5 (D-24): height grows by the iOS home-indicator inset
          // and consumes the inset as padding-bottom so the tappable row keeps
          // its full height above the indicator.
          'h-[calc(var(--bottom-nav-height)+var(--safe-area-bottom))]',
          'pb-[var(--safe-area-bottom)]'
        )}
      >
        {/* Decorative desktop hardware rivets (codex2.png §7) */}
        <span
          aria-hidden="true"
          className="equoria-bottom-ribbon__rivet equoria-bottom-ribbon__rivet--tl"
        />
        <span
          aria-hidden="true"
          className="equoria-bottom-ribbon__rivet equoria-bottom-ribbon__rivet--bl"
        />
        <span
          aria-hidden="true"
          className="equoria-bottom-ribbon__rivet equoria-bottom-ribbon__rivet--tr"
        />
        <span
          aria-hidden="true"
          className="equoria-bottom-ribbon__rivet equoria-bottom-ribbon__rivet--br"
        />

        {navRealms.map((realm) => {
          const current = realm.id === here;
          const open = realm.id === openRealm;
          const visibleLabel = isCompactPhone && realm.shortName ? realm.shortName : realm.name;

          return (
            <button
              key={realm.id}
              type="button"
              onClick={() => onRealmClick(open ? null : realm.id)}
              data-testid={`bottom-nav-${realm.id}`}
              data-active={current ? 'true' : 'false'}
              aria-label={realm.name}
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-current={current ? 'location' : undefined}
              className="nav-touch-target equoria-realm-btn"
            >
              <span className="equoria-realm-btn__medallion" aria-hidden="true">
                <realm.Icon className="w-5 h-5" />
              </span>
              <span className="equoria-realm-btn__label">{visibleLabel}</span>
              {current && (
                <span
                  data-testid={`bottom-nav-active-dot-${realm.id}`}
                  aria-hidden="true"
                  className="equoria-realm-btn__dot"
                />
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default BottomNav;
