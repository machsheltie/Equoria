/**
 * RealmSubmenu — directly attached realm submenu anchored above the 5-realm
 * bottom ribbon (Equoria-rouwz / codex2.png §10–§11, BF-02).
 *
 * - For WORLD: renders the painted location gallery strip (horizontal desktop
 *   row / 2-column mobile grid) with Equoria Town + every live World location.
 * - For HOME, COMMUNITY, MARKETPLACE, COMPETE: renders a Moonlit Indigo Slate &
 *   Brushed Gilt submenu tray with the realm's overview page and all places.
 * - Full keyboard focus management (NAV-05): moves focus inside on open, traps
 *   Tab / Shift+Tab, marks background inert, closes on Escape / backdrop / X /
 *   navigation, and restores focus to the triggering medallion.
 */

import { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useBackClosesDialog, closeMenuOnLinkClick } from '@/hooks/useBackClosesDialog';
import '@/styles/navigation.css';
import {
  currentMenuHref,
  menuHrefs,
  overviewHref,
  realmPlaces,
  navRealms,
  type NavRealm,
  type NavRealmId,
} from './navItems';

interface RealmSubmenuProps {
  realm: NavRealmId | null;
  onClose: () => void;
  /** The dressing room is open, so Home lists Avatar. */
  avatarOpen?: boolean;
}

const focusableSelector =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Make every other child of <body> inert while the submenu dialog is open. */
function makeBackgroundInert(keep: HTMLElement): () => void {
  const madeInert: Element[] = [];
  for (const element of Array.from(document.body.children)) {
    if (element === keep || element.hasAttribute('inert')) continue;
    element.setAttribute('inert', '');
    madeInert.push(element);
  }
  return () => {
    for (const element of madeInert) element.removeAttribute('inert');
  };
}

export function RealmSubmenu({ realm, onClose, avatarOpen = false }: RealmSubmenuProps) {
  const location = useLocation();
  const layerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const isOpen = realm !== null;
  const activeRealm: NavRealm | undefined = realm
    ? navRealms.find((entry) => entry.id === realm)
    : undefined;
  const currentHref = currentMenuHref(location.pathname, location.search, menuHrefs(avatarOpen));
  const ownHref = activeRealm && overviewHref(activeRealm);
  const places = activeRealm ? realmPlaces(activeRealm, avatarOpen) : [];

  // Lock body scroll while the attached submenu modal is open (matches NavPanel).
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const layer = layerRef.current;
    const restoreBackground = layer ? makeBackgroundInert(layer) : () => {};
    panelRef.current?.querySelector<HTMLElement>(focusableSelector)?.focus();
    return () => {
      restoreBackground();
      if (opener?.isConnected) opener.focus();
    };
  }, [isOpen, realm]);

  // Back closes the submenu before leaving the page (Equoria-j37s6).
  useBackClosesDialog(isOpen, onClose);
  const closeLink = closeMenuOnLinkClick(onClose);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(focusableSelector)
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && panelRef.current.contains(active);
      if (event.shiftKey && (active === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    },
    [onClose]
  );

  useEffect(() => {
    if (!isOpen) return;
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleKeyDown]);

  if (!isOpen || !activeRealm) return null;

  const isWorld = activeRealm.id === 'world';

  return createPortal(
    <div ref={layerRef} data-testid="realm-submenu-layer">
      {/* Click-outside scrim */}
      <div
        className="equoria-submenu-backdrop"
        onClick={onClose}
        aria-hidden="true"
        data-testid="realm-submenu-backdrop"
      />

      <div className="equoria-submenu-dock">
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label={activeRealm.name}
          data-testid={`realm-submenu-${activeRealm.id}`}
          className={cn('equoria-submenu-panel', !isWorld && 'equoria-submenu-panel--compact')}
        >
          <div className="equoria-submenu-panel__header">
            <h2 className="equoria-submenu-panel__title">
              <activeRealm.Icon className="w-4 h-4 text-[var(--gold-primary)]" aria-hidden="true" />
              <span>{activeRealm.name}</span>
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${activeRealm.name} menu`}
              data-testid="realm-submenu-close"
              className="nav-touch-target equoria-hud-medallion"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <nav aria-label={`${activeRealm.name} destinations`}>
            {isWorld ? (
              <ul className="equoria-world-gallery" data-testid="world-submenu-gallery">
                {ownHref && (
                  <li>
                    <Link
                      to={ownHref}
                      onClick={closeLink}
                      aria-current={ownHref === currentHref ? 'page' : undefined}
                      data-testid="world-submenu-card-equoria-town"
                      className="equoria-world-card"
                    >
                      {activeRealm.overviewArtwork && (
                        <span
                          aria-hidden="true"
                          className="equoria-world-card__bg"
                          style={{ backgroundImage: `url(${activeRealm.overviewArtwork})` }}
                        />
                      )}
                      <span aria-hidden="true" className="equoria-world-card__scrim" />
                      <span className="equoria-world-card__body">
                        <span className="equoria-world-card__label">Equoria Town</span>
                        <span className="equoria-world-card__emblem" aria-hidden="true">
                          <activeRealm.Icon className="w-3.5 h-3.5" />
                        </span>
                      </span>
                    </Link>
                  </li>
                )}
                {places.map((item) => {
                  const active = item.href === currentHref;
                  const slug = item.href.replace(/^\//, '').replace(/[^a-z0-9-]/gi, '-');
                  return (
                    <li key={item.href}>
                      <Link
                        to={item.href}
                        onClick={closeLink}
                        aria-current={active ? 'page' : undefined}
                        data-testid={`world-submenu-card-${slug}`}
                        className="equoria-world-card"
                      >
                        <span
                          aria-hidden="true"
                          className="equoria-world-card__bg"
                          style={
                            item.artwork
                              ? { backgroundImage: `url(${item.artwork})` }
                              : item.artworkGradient
                                ? { backgroundImage: item.artworkGradient }
                                : undefined
                          }
                        />
                        <span aria-hidden="true" className="equoria-world-card__scrim" />
                        <span className="equoria-world-card__body">
                          <span className="equoria-world-card__label">{item.name}</span>
                          <span className="equoria-world-card__emblem" aria-hidden="true">
                            <item.Icon className="w-3.5 h-3.5" />
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <ul
                className="equoria-realm-links"
                data-testid={`realm-submenu-links-${activeRealm.id}`}
              >
                {ownHref && (
                  <li>
                    <Link
                      to={ownHref}
                      onClick={closeLink}
                      aria-current={ownHref === currentHref ? 'page' : undefined}
                      className="equoria-realm-link"
                    >
                      <activeRealm.Icon
                        className="w-4 h-4 shrink-0 text-[var(--gold-primary)]"
                        aria-hidden="true"
                      />
                      <span>{activeRealm.name}</span>
                    </Link>
                  </li>
                )}
                {places.map((item) => {
                  const active = item.href === currentHref;
                  return (
                    <li key={item.href}>
                      <Link
                        to={item.href}
                        onClick={closeLink}
                        aria-current={active ? 'page' : undefined}
                        className="equoria-realm-link"
                      >
                        <item.Icon
                          className="w-4 h-4 shrink-0 text-[var(--gold-primary)]"
                          aria-hidden="true"
                        />
                        <span>{item.name}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </nav>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default RealmSubmenu;
