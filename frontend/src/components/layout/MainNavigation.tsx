/**
 * MainNavigation — Moonlit Stable Hardware Top HUD bar (Equoria-rouwz / codex2.png, BF-02).
 *
 * Owner ruling 2026-12-04 (BF-02-FINAL):
 *   - Moonlit Indigo Slate & Brushed Gilt hardware bar matching codex2.png (§4-§6)
 *   - Left: Mobile hamburger (<1024px) + EQ balance (/bank) + Messages (/messages)
 *   - Center: Centered EQUORIA wordmark (Dragon Tales, weight 400)
 *   - Right: Notifications bell (resting/unread/hover/focus/pressed) + Need Help (!) +
 *     Settings / Avatar + Logout
 *   - ZERO top-bar Global Search and ZERO Chronicle button (show results stay on
 *     horse Competition Results; stable events route to Notifications).
 */

import React, { useEffect, useRef } from 'react';
import { Link, useLocation, useMatch } from 'react-router';
import { Bell, LogOut, Mail, Settings } from 'lucide-react';
import { useUnreadCount } from '@/hooks/api/useMessages';
import { useGameNotifications } from '@/hooks/api/useGameNotifications';
// Equoria-rgyv (ADR-011): live SSE nudge — invalidates the notification
// query on server events so the bell updates immediately. The database is the
// source of truth. The stream makes updates immediate; without it the page
// catches up when the tab is shown again, on a page change or when the stream
// returns.
import { useEventStream } from '@/hooks/api/useEventStream';
import { useAuth } from '@/contexts/AuthContext';
import { Breadcrumb } from '@/components/layout/Breadcrumb';
import { cn } from '@/lib/utils';
import '@/styles/navigation.css';

interface MainNavigationProps {
  /**
   * Hamburger click handler — opens the full NavPanel overlay on compact viewports.
   */
  onOpenNav?: () => void;
  /**
   * When true, hides the hamburger trigger on desktop where the persistent
   * 5-realm bottom ribbon + attached submenus own navigation.
   */
  hideHamburger?: boolean;
}

/**
 * Publishes the header's real height as --roster-pin-top, where the stable's
 * barns pin below it and chapter and news links land: with large browser text
 * the bar can take a second row (Equoria-0uou6). tokens.css holds the value
 * until the first measurement.
 */
function useRosterPinTop(headerRef: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const root = document.documentElement.style;
    const publish = () => {
      const { height } = header.getBoundingClientRect();
      if (height > 0) root.setProperty('--roster-pin-top', `${height}px`);
    };
    // Once at once: a page below (the Guide) may scroll by it before the observer's first call.
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(header, { box: 'border-box' });
    return () => {
      observer.disconnect();
      root.removeProperty('--roster-pin-top');
    };
  }, [headerRef]);
}

const MainNavigation: React.FC<MainNavigationProps> = ({ onOpenNav, hideHamburger = false }) => {
  const location = useLocation();
  const headerRef = useRef<HTMLElement>(null);
  useRosterPinTop(headerRef);
  const { data: unreadData } = useUnreadCount();
  const { data: gameNotifsData } = useGameNotifications();
  const { user, logout, isLoggingOut } = useAuth();
  // Open the live event stream for the duration the nav (always-mounted in
  // the authenticated shell) is on screen, for the player it shows: Log Out and
  // the end of a session close it at once (Equoria-i949y).
  // Under the local sign-in bypass (AuthContext) the player shown is made up, so
  // there is nobody to compare the stream's player with. Written out here so a
  // production build drops it.
  const isMadeUpPlayer =
    import.meta.env.DEV === true && import.meta.env.VITE_DEV_BYPASS_AUTH === 'true';
  useEventStream({
    enabled: !isLoggingOut && Boolean(user),
    playerId: isMadeUpPlayer ? undefined : user?.id,
  });

  const dmUnread = unreadData?.count ?? 0;
  const gameUnread = gameNotifsData?.unreadCount ?? 0;
  const totalUnread = dmUnread + gameUnread;
  // Unknown balance is "—", never a believable 0 (Equoria-bvddn.39); a real 0 stays 0.
  const displayMoney = user?.money == null ? '—' : `${user.money.toLocaleString()} EQ`;
  const showBreadcrumb = location.pathname !== '/';
  // The horse page has its own way back, so on a phone the strip would stand empty.
  const isHorsePage = useMatch('/horses/:id') !== null;

  return (
    <header ref={headerRef} role="banner" className="equoria-top-hud" data-testid="main-navigation">
      <div className="equoria-top-hud__bar">
        {/* Left: optional mobile hamburger + Money pill + Messages button */}
        <div className="equoria-top-hud__left">
          {!hideHamburger && (
            <button
              type="button"
              onClick={() => onOpenNav?.()}
              className="nav-touch-target equoria-hud-medallion"
              aria-label="Open menu"
              data-testid="hamburger-menu"
              data-onboarding-target="nav-menu"
            >
              <span className="flex flex-col items-center justify-center gap-1" aria-hidden="true">
                <span className="block w-3.5 h-0.5 bg-current rounded-sm" />
                <span className="block w-3.5 h-0.5 bg-current rounded-sm" />
                <span className="block w-3.5 h-0.5 bg-current rounded-sm" />
              </span>
            </button>
          )}

          {/* Money pill */}
          <Link
            to="/bank"
            className="nav-touch-target equoria-hud-pill tabular-nums"
            data-testid="coins-display"
            data-onboarding-target="nav-coins"
          >
            <span>{displayMoney}</span>
          </Link>

          {/* Messages — stays in top HUD bar per owner ruling BF-02-FINAL (no Chronicle) */}
          <Link
            to="/messages"
            className="nav-touch-target equoria-hud-pill"
            aria-label={`Messages${dmUnread > 0 ? `, ${dmUnread} unread` : ''}`}
            data-testid="top-hud-messages"
          >
            <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="equoria-hud-pill__label">Messages</span>
            {dmUnread > 0 && (
              <span className="equoria-hud-pill__badge" data-testid="top-hud-messages-badge">
                {dmUnread}
              </span>
            )}
          </Link>
        </div>

        {/* Center: EQUORIA wordmark (Dragon Tales, weight 400) */}
        <div className="equoria-top-hud__center">
          <Link to="/" className="equoria-top-hud__wordmark" data-onboarding-target="nav-logo">
            Equoria
          </Link>
        </div>

        {/* Right: Notifications bell + Need Help (!) + Settings/Avatar + Logout */}
        <div className="equoria-top-hud__right">
          {/* Notification bell (codex2.png §5 resting/unread/hover/focus/pressed states) */}
          <Link
            to="/messages"
            className={cn(
              'nav-touch-target equoria-hud-medallion',
              totalUnread > 0 && 'equoria-hud-medallion--unread'
            )}
            aria-label={`Notifications${totalUnread > 0 ? `, ${totalUnread} unread` : ''}`}
            data-testid="notification-indicator"
            data-onboarding-target="nav-notifications"
          >
            <Bell className="w-4 h-4" aria-hidden="true" />
            {totalUnread > 0 && (
              <span className="equoria-hud-unread-dot" data-testid="notification-dot" />
            )}
          </Link>

          {/* Need Help? (Equoria-vc5x1) */}
          <Link
            to="/help"
            className="nav-touch-target equoria-hud-medallion text-sm font-bold"
            aria-label="Need Help?"
            title="Need Help?"
            data-testid="need-help-button"
          >
            <span aria-hidden="true">!</span>
          </Link>

          {/* User Settings / Avatar medallion */}
          <Link
            to="/settings"
            className="nav-touch-target equoria-hud-medallion"
            aria-label="User settings"
            data-testid="user-avatar"
          >
            {user?.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt=""
                className="w-full h-full rounded-full object-cover"
              />
            ) : (
              <Settings className="w-4 h-4" aria-hidden="true" />
            )}
          </Link>

          {/* Logout medallion */}
          <button
            type="button"
            onClick={() => logout()}
            disabled={isLoggingOut}
            className="nav-touch-target equoria-hud-medallion equoria-hud-medallion--danger"
            aria-label="Log out"
            data-testid="logout-button"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Route breadcrumb trail — tucked beneath the HUD bar on spoke/detail pages */}
      {showBreadcrumb && (
        <div
          className={cn(
            'equoria-top-hud__breadcrumb',
            isHorsePage && 'equoria-top-hud__breadcrumb--wide-only'
          )}
        >
          <div className="equoria-top-hud__breadcrumb-inner">
            <Breadcrumb />
          </div>
        </div>
      )}
    </header>
  );
};

export default MainNavigation;
