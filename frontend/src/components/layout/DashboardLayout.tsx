/**
 * DashboardLayout — Moonlit Stable Hardware authenticated shell (Equoria-rouwz / codex2.png).
 *
 * Owner ruling 2026-12-04 (BF-02-FINAL):
 *   - Replaces the legacy 14-link left SidebarNav with the persistent 5-realm
 *     bottom ribbon (HOME / WORLD / COMMUNITY / MARKETPLACE / COMPETE) and its
 *     directly attached realm submenu (including the painted WORLD location gallery).
 *   - Top HUD bar (MainNavigation) frames the EQ balance, Messages, centered EQUORIA
 *     wordmark, Notifications bell, Need Help (!), Settings/Avatar, and Logout.
 *   - Mobile (<1024px) also exposes the top-bar hamburger for the full NavPanel.
 *   - PageBackground renders the scene-appropriate artwork behind all content.
 */

import React, { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import MainNavigation from './MainNavigation';
import { PageBackground, usePageBackground } from './PageBackground';
import { BottomNav } from './BottomNav';
import { RealmSubmenu } from './RealmSubmenu';
import { NavPanel } from './NavPanel';
import { LegalFooterLinks } from './LegalFooterLinks';
import type { NavRealmId } from './navItems';
import {
  ContextualBottomActionsProvider,
  useContextualBottomActionsHost,
} from './ContextualBottomActions';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useAvatarOpen } from '@/hooks/api/useAvatar';
import { cn } from '@/lib/utils';
import type { SceneKey } from '@/hooks/useResponsiveBackground';
import '@/styles/fullWidthPage.css';

/**
 * Routes with dedicated artwork that must not be overridden by the scene
 * system. These were established before Epic 22 and ship with real images.
 */
const staticBg: Record<string, string> = {
  '/farrier': '/assets/art/farrier.webp',
  '/vet': '/images/equinehospital.webp',
  '/feed-shop': '/images/feedstore2.webp',
  '/tack-shop': '/images/tackstore.webp',
};

/**
 * Derive the PageBackground scene from the current route pathname.
 * Only called for routes not covered by staticBg or horse-detail.
 */
function getSceneForPath(pathname: string): SceneKey {
  if (pathname === '/') return 'hub';
  if (pathname.startsWith('/training')) return 'training';
  if (pathname.startsWith('/competition')) return 'competition';
  if (pathname.startsWith('/breeding') || pathname.startsWith('/foal')) return 'breeding';
  if (pathname.startsWith('/horses/')) return 'horse-detail';
  if (
    pathname.startsWith('/world') ||
    pathname.startsWith('/community') ||
    pathname.startsWith('/clubs') ||
    pathname.startsWith('/players') ||
    pathname.startsWith('/messages') ||
    pathname.startsWith('/message-board')
  ) {
    return 'world';
  }
  return 'default';
}

/**
 * Pages that run from edge to edge (Equoria-7ho8q.6.4), each on its own ground: a CSS
 * background, or a painting that stays put behind the page. Null keeps the gutters and
 * the painted background. The stable page is one (Q-DESK-1108 A), on Stacey's painting
 * of the stable (Equoria-7ho8q.6.14); /stable, which only leads there, stands on the
 * same one so that no other picture flashes. The Hall of Fame is one dark slate wall
 * (Equoria-r7nhc.5). The horse page (Equoria-mz0at.5) adds itself here.
 */
type PageGround = string | { painting: string };

const stableGround: PageGround = { painting: '/images/bg-stable.webp' };

const grounds: Record<string, PageGround> = {
  '/': stableGround,
  '/stable': stableGround,
  '/hall-of-fame': 'var(--horse-page-ground)',
};

function groundOf(pathname: string): PageGround | null {
  return grounds[pathname.replace(/(.)\/$/, '$1')] ?? null;
}

export interface DashboardLayoutProps {
  fullWidthGround?: (_pathname: string) => PageGround | null;
}

const DashboardLayout: React.FC<DashboardLayoutProps> = ({ fullWidthGround = groundOf }) => {
  const location = useLocation();
  const ground = fullWidthGround(location.pathname);

  // Desktop hides the phone hamburger because the persistent 5-realm bottom
  // ribbon + attached submenus handle all navigation (codex2.png §4 & §6).
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [isFullNavOpen, setIsFullNavOpen] = useState(false);
  const [openRealm, setOpenRealm] = useState<NavRealmId | null>(null);
  const avatarOpen = useAvatarOpen();

  // Close open menus on route change so stale drawers never linger across navigations.
  useEffect(() => {
    setOpenRealm(null);
    setIsFullNavOpen(false);
  }, [location.pathname, location.search]);

  const handleRealmClick = (realm: NavRealmId | null) => {
    setIsFullNavOpen(false);
    setOpenRealm(realm);
  };

  // Equoria-o5hub.5 (D-24) — single contextual bottom-action slot.
  // Because the 5-realm bottom ribbon is now persistent on BOTH mobile and
  // desktop (Equoria-rouwz), the contextual slot always sits cleanly above it.
  const bottomActions = useContextualBottomActionsHost();

  const staticSrc =
    staticBg[location.pathname] ??
    (location.pathname.startsWith('/horses/') ? '/images/bg-horse-detail.webp' : undefined);
  const scene = staticSrc ? undefined : getSceneForPath(location.pathname);
  const sceneStyle = usePageBackground({ scene, src: staticSrc });
  const painting = ground && typeof ground === 'object' ? ground.painting : undefined;
  const ownStyle = painting ? undefined : ({ '--page-ground': ground } as React.CSSProperties);
  const bgStyle = ground ? ownStyle : sceneStyle;

  return (
    <ContextualBottomActionsProvider value={bottomActions.contextValue}>
      {/* app-shell: the bars are on screen, so the page keeps their room (navigation.css). */}
      <div
        className={cn(
          'app-shell min-h-screen relative flex flex-col',
          ground && 'full-width-shell'
        )}
        style={bgStyle}
      >
        {painting && <PageBackground src={painting} />}

        {/* Skip-to-content link — visible on focus (WCAG 2.1 §13) */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[var(--z-modal)] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-[var(--gold-primary)] focus:text-[var(--bg-deep-space)] focus:font-semibold focus:outline-none"
        >
          Skip to main content
        </a>

        {/* Main column (top HUD + content + footer + persistent bottom ribbon spacer) */}
        <div className="flex-1 flex flex-col min-w-0">
          <MainNavigation
            onOpenNav={() => {
              setOpenRealm(null);
              setIsFullNavOpen(true);
            }}
            hideHamburger={isDesktop}
          />

          <div
            className={
              ground
                ? 'full-width-page'
                : cn(
                    'relative z-[var(--z-raised)] flex-1 flex max-w-[1440px] mx-auto w-full px-4 md:px-8 gap-6',
                    bottomActions.hasActions
                      ? // Contextual bar registered: reserve ribbon + actions + gap on all viewports.
                        'pb-[var(--content-bottom-reserve)] md:pb-[var(--content-bottom-reserve-desktop)]'
                      : // Default: reserve persistent 5-realm bottom ribbon + safe-area on all viewports.
                        'pb-[calc(var(--bottom-nav-height)+var(--safe-area-bottom)+1rem)]'
                  )
            }
          >
            <main id="main-content" className="flex-1 min-w-0">
              <Outlet />
            </main>
          </div>

          {/* Atmospheric footer — sits above the persistent 5-realm bottom ribbon
              (and above ContextualBottomActions when a route registers one). */}
          <footer
            className={cn(
              'relative z-[var(--z-raised)] mt-auto border-t border-[var(--glass-border)]',
              bottomActions.hasActions
                ? 'pb-[var(--content-bottom-reserve)] md:pb-[var(--content-bottom-reserve-desktop)]'
                : 'pb-[calc(var(--bottom-nav-height)+var(--safe-area-bottom))]'
            )}
            aria-label="Game footer"
            style={{
              background: 'var(--footer-bg)',
              backdropFilter: 'var(--glass-bg-filter)',
              WebkitBackdropFilter: 'var(--glass-bg-filter)',
            }}
          >
            <div
              className="h-px w-full"
              aria-hidden="true"
              style={{
                background:
                  'linear-gradient(90deg, transparent, var(--footer-divider-gold), transparent)',
              }}
            />
            <div className="py-8 text-center">
              <p
                className="text-sm tracking-[0.2em] uppercase opacity-30 select-none"
                style={{
                  fontFamily: 'var(--font-wordmark)',
                  fontWeight: 400,
                  fontSynthesis: 'none',
                  color: 'var(--gold-primary)',
                  textShadow: 'var(--footer-gold-glow)',
                  // So faint, it cannot be read on a plain ground (Equoria-r7nhc.5).
                  opacity: typeof ground === 'string' ? 0.75 : undefined,
                }}
              >
                Equoria
              </p>
              <p className="text-2xs text-[var(--text-secondary)] mt-1 tracking-wide">
                A world of horses, stars, and legacy
              </p>
              <LegalFooterLinks className="mt-3" />
            </div>
          </footer>
        </div>

        {/* Contextual bottom-action slot (Equoria-o5hub.5 / D-24) — stacks above
          the persistent 5-realm bottom ribbon on both mobile and desktop. */}
        {bottomActions.hasActions && (
          <div
            ref={bottomActions.setContainer}
            data-testid="contextual-bottom-actions"
            className="fixed left-0 right-0 z-[var(--z-nav)] bottom-[calc(var(--bottom-nav-height)+var(--safe-area-bottom))]"
          />
        )}

        {/* Persistent 5-realm bottom ribbon (desktop & mobile; codex2.png §7–§9) */}
        <BottomNav openRealm={openRealm} onRealmClick={handleRealmClick} />

        {/* Directly attached realm submenu (including painted WORLD gallery; codex2.png §10–§11) */}
        <RealmSubmenu
          realm={openRealm}
          onClose={() => setOpenRealm(null)}
          avatarOpen={avatarOpen}
        />

        {/* Mobile full-menu drawer opened from the top-bar hamburger */}
        <NavPanel
          isOpen={isFullNavOpen}
          onClose={() => setIsFullNavOpen(false)}
          avatarOpen={avatarOpen}
        />
      </div>
    </ContextualBottomActionsProvider>
  );
};

export default DashboardLayout;
