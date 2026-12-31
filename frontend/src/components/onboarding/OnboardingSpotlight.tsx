/**
 * OnboardingSpotlight
 *
 * App-level overlay component that guides new players through the 10-step
 * onboarding tour using a pulsing ring spotlight + anchored tooltip card.
 *
 * Architecture: Charlie's data-driven step engine + Alice's visual spotlight
 * + Dana's [data-onboarding-target] attribute bridge.
 *
 * Rules:
 *   - Only active when completedOnboarding === false AND onboardingStep >= 1
 *   - When on the correct route and target element found: renders spotlight ring + tooltip
 *   - When on wrong route or target not found or out of sight: renders a floating guide card
 *     with navigation
 *   - On a page that gives the card a place of its own (tourPlace.ts) the card stands there,
 *     ringed or not, and lies over nothing; only the ring is drawn over the page. Such a card
 *     is part of the page and no pop-up: it is no dialog, and Back is the page's own
 *   - "Next →" advances step; "Skip tutorial" calls complete-onboarding immediately
 *   - The server completes onboarding when the tour reaches step 10. So "Next →"
 *     on card 9 only reveals card 10 here, and card 10's "Finish!" makes that
 *     last advance (Equoria-hlo5x: the advance from card 9 used to close the
 *     tour before card 10 was ever seen).
 */

import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation } from 'react-router';
import { useAuth } from '@/contexts/AuthContext';
import { useAdvanceOnboarding, useCompleteOnboarding } from '@/hooks/api/useOnboarding';
import { Button } from '@/components/ui/button';
import { useBackClosesDialog } from '@/hooks/useBackClosesDialog';
import { useTourPlace } from './tourPlace';
import { isWelcomePending } from './welcomePending';
import './tourCard.css';

/** Step definition for the guided onboarding tour */
interface OnboardingStep {
  step: number;
  message: string;
  route: string;
  highlightTarget: string;
}

/** The 10-step onboarding tour flow */
const onboardingSteps: OnboardingStep[] = [
  {
    step: 1,
    message: 'Welcome! Start by collecting your week’s pay from the Bank.',
    route: '/bank',
    highlightTarget: 'bank-claim-button',
  },
  {
    step: 2,
    message: 'Explore the World Hub — this is where all game locations live.',
    route: '/world',
    highlightTarget: 'world-hub-explore',
  },
  {
    step: 3,
    message: 'Shoe a horse at the farrier. Each horse can be shod once a week.',
    route: '/farrier',
    highlightTarget: 'farrier-book-button',
  },
  {
    step: 4,
    message: 'Visit the Feed Shop to purchase nutrition for your horse.',
    route: '/feed-shop',
    highlightTarget: 'feed-shop-purchase-button',
  },
  {
    step: 5,
    message: 'Schedule a veterinary health check to keep your horse healthy.',
    route: '/vet',
    highlightTarget: 'vet-book-button',
  },
  {
    step: 6,
    message: 'Hire a rider to partner with your horse in competitions.',
    route: '/riders',
    highlightTarget: 'rider-hire-button',
  },
  {
    step: 7,
    message: 'Hire a groom to care for your horse day-to-day.',
    route: '/grooms',
    highlightTarget: 'groom-hire-button',
  },
  {
    step: 8,
    message: "Begin a training session to build your horse's skill in a discipline.",
    route: '/training',
    highlightTarget: 'training-start-button',
  },
  {
    step: 9,
    message: 'Enter your first competition and see how your horse performs!',
    route: '/competitions',
    highlightTarget: 'competition-enter-button',
  },
  {
    step: 10,
    message:
      "Finally, open a horse's Equip page to attach tack and choose feed — both give stat bonuses in competition.",
    route: '/',
    highlightTarget: undefined,
  },
];

/** Location name map for user-friendly navigation labels */
const routeLabels: Record<string, string> = {
  '/bank': 'Bank',
  '/world': 'World Hub',
  '/farrier': 'Farrier',
  '/feed-shop': 'Feed Shop',
  '/vet': 'Veterinarian',
  '/riders': 'Riders',
  '/grooms': 'Grooms',
  '/training': 'Training Center',
  '/competitions': 'Competitions',
  '/inventory': 'Inventory',
  '/': 'Stable',
};

/** The last card (Equoria-hlo5x): shown after card 9, its Finish! completes the tour. */
const finalStep = onboardingSteps.length;

/** How long the page gets to draw its content before the tour looks for the target. */
const mountMs = 150;
/** A page reading its next item takes its button away for a moment: the ring waits this long. */
const goneMs = 1000;

/** On the page, and not in a part of it that is out of sight. */
const isInSight = (element: Element) =>
  getComputedStyle(element).visibility === 'visible' && (element.checkVisibility?.() ?? true);

/**
 * For a page with a place for the card: the whole target is in the open, between the game's two
 * bars and inside every box of the page that scrolls, and the card is not scrolled away. A ring
 * goes over none of the page's other parts, and is never the only thing left of the tour.
 */
function isInTheOpen(element: Element, place: HTMLElement) {
  const { top, bottom } = element.getBoundingClientRect();
  // The room the page keeps for the bars (navigation.css).
  const bars = getComputedStyle(document.documentElement);
  const head = parseFloat(bars.scrollPaddingTop) || 0;
  const foot = window.innerHeight - (parseFloat(bars.scrollPaddingBottom) || 0);
  if (top < head || bottom > foot || place.getBoundingClientRect().bottom < head) return false;
  const page = place.parentElement;
  for (let box = element.parentElement; box && box !== page; box = box.parentElement) {
    if (['visible', ''].includes(getComputedStyle(box).overflowY)) continue;
    const edge = box.getBoundingClientRect();
    if (top < edge.top || bottom > edge.bottom) return false;
  }
  return true;
}

const isSamePlace = (a: DOMRect | null, b: DOMRect) =>
  a !== null &&
  a.top === b.top &&
  a.left === b.left &&
  a.width === b.width &&
  a.height === b.height;

/**
 * Where the ring goes; null while there is nothing to ring. Once a target has been ringed, the
 * ring follows it as the page changes and lets go of one that is hidden or gone (Equoria-dcpyc.12).
 */
function useTargetRect(target: string | null, pathname: string, place: HTMLElement | null) {
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  // The card is held inside the window: a new size draws it again, ring moved or not.
  const [, setSizes] = useState(0);

  useEffect(() => {
    if (target === null) {
      setTargetRect(null);
      return undefined;
    }
    let isFollowing = false;
    let goneTimer: number | undefined;

    const look = () => {
      const marked = [...document.querySelectorAll(`[data-onboarding-target="${target}"]`)];
      const shown = marked.find(
        (element) => isInSight(element) && (!place || isInTheOpen(element, place))
      );
      if (!shown && marked.length === 0 && isFollowing) {
        goneTimer ??= window.setTimeout(() => setTargetRect(null), goneMs);
        return;
      }
      window.clearTimeout(goneTimer);
      goneTimer = undefined;
      if (!shown) {
        setTargetRect(null);
        return;
      }
      isFollowing = true;
      const rect = shown.getBoundingClientRect();
      setTargetRect((before) => (isSamePlace(before, rect) ? before : rect));
    };

    const resized = () => {
      look();
      setSizes((count) => count + 1);
    };

    const timer = window.setTimeout(look, mountMs);

    // The scroll of a box inside the page does not rise to the window: hear it on the way down.
    const scrolls = { passive: true, capture: true };
    window.addEventListener('scroll', look, scrolls);
    window.addEventListener('resize', resized, { passive: true });
    const changes = new MutationObserver(() => {
      if (isFollowing) look();
    });
    changes.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'data-onboarding-target'],
    });
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(goneTimer);
      window.removeEventListener('scroll', look, scrolls);
      window.removeEventListener('resize', resized);
      changes.disconnect();
    };
  }, [target, pathname, place]);

  return targetRect;
}

const ringPad = 6;
const ringAround = (target: DOMRect, pad = ringPad): React.CSSProperties => ({
  position: 'fixed',
  top: target.top - pad,
  left: target.left - pad,
  width: target.width + pad * 2,
  height: target.height + pad * 2,
  borderRadius: 'var(--radius-md)',
  pointerEvents: 'none',
  animation: 'onboarding-ring-pulse 1.8s ease-in-out infinite',
  zIndex: 'var(--z-dropdown)' as unknown as number, // just below the tooltip card
});

const OnboardingSpotlight: React.FC = () => {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { mutate: advanceStep, isPending: isAdvancing } = useAdvanceOnboarding();
  const { mutate: skipTutorial, isPending: isSkipping } = useCompleteOnboarding();
  const [finalCardOpen, setFinalCardOpen] = useState(false);

  // Only active during the guided tour (step 1–10, completedOnboarding still false).
  // The one-time welcome note goes first (Equoria-kd2dd): while it is owed the tour
  // stays quiet, so its Escape-skips-the-tour key cannot also fire on the note's Escape.
  const isActive =
    !isLoading &&
    user !== null &&
    user.completedOnboarding === false &&
    typeof user.onboardingStep === 'number' &&
    user.onboardingStep >= 1 &&
    !isWelcomePending(user);

  const serverStep = isActive ? user!.onboardingStep! : 0;
  const stepIndex = finalCardOpen && serverStep === finalStep - 1 ? finalStep - 1 : serverStep - 1;
  const activeStep = onboardingSteps[stepIndex] ?? null;
  const place = useTourPlace();
  const targetRect = useTargetRect(
    (isActive && activeStep?.highlightTarget) || null,
    location.pathname,
    place
  );

  // Keyboard: Escape skips tutorial
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!isActive) return;
      if (e.key === 'Escape') {
        skipTutorial();
      }
    },
    [isActive, skipTutorial]
  );

  // Back takes the same path as Escape (skip the tour) while the spotlight
  // tooltip, the tour's pop-up (role=dialog), is showing. The floating guide
  // card is not a pop-up, so Back leaves the page as usual (Equoria-j37s6).
  // Nor is a card in the page's own place. Its ring comes and goes as the page is
  // scrolled, and a history step taken back then makes the browser put back an old
  // scroll position: the page jumped under the player's hand (Equoria-dcpyc.12).
  const skipOnBack = useCallback(() => skipTutorial(), [skipTutorial]);
  const spotlightShown =
    isActive &&
    activeStep !== null &&
    targetRect !== null &&
    location.pathname === activeStep.route;
  useBackClosesDialog(spotlightShown && !place, skipOnBack);

  useEffect(() => {
    if (!isActive) return;
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isActive, handleKeyDown]);

  if (!isActive || !activeStep) return null;

  const isOnCorrectRoute = location.pathname === activeStep.route;
  const isPending = isAdvancing || isSkipping;
  const locationLabel = routeLabels[activeStep.route] ?? activeStep.route;
  const isFinalCard = activeStep.step === finalStep;
  const onNext = () => {
    if (activeStep.step === finalStep - 1) {
      setFinalCardOpen(true);
      return;
    }
    advanceStep();
  };
  const nextLabel = isPending ? 'Saving…' : isFinalCard ? 'Finish!' : 'Next →';

  // ── A CARD IN THE PAGE'S OWN PLACE ─────────────────────────────────────────
  // One card, ringed or not, so that nothing under it moves when the ring comes and goes.
  if (place) {
    // A row as wide as the glass is ringed inside itself: around it, the ring would lie over the
    // rows above and below, with its sides off the screen.
    const pad = targetRect !== null && targetRect.left < ringPad ? -ringPad : ringPad;
    return (
      <>
        {spotlightShown && <div style={ringAround(targetRect, pad)} aria-hidden="true" />}
        {createPortal(
          <section
            className="tour-card"
            aria-label={`Onboarding step ${activeStep.step} of ${onboardingSteps.length}`}
          >
            <p className="tour-card__step">
              Step {activeStep.step} of {onboardingSteps.length}
            </p>
            <p className="tour-card__words">{activeStep.message}</p>
            <div className="tour-card__ways">
              {isOnCorrectRoute ? (
                <Button onClick={onNext} disabled={isPending}>
                  {nextLabel}
                </Button>
              ) : (
                <Button onClick={() => navigate(activeStep.route)} disabled={isPending}>
                  Go to {locationLabel} →
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => skipTutorial()} disabled={isPending}>
                Skip tutorial
              </Button>
            </div>
          </section>,
          place
        )}
      </>
    );
  }

  // ── FLOATING GUIDE CARD (wrong route or target not found) ──────────────────
  if (!isOnCorrectRoute || targetRect === null) {
    return (
      <div
        className="fixed bottom-24 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-sm z-[var(--z-modal)]
          bg-[var(--celestial-navy-900)] border border-[var(--celestial-primary)]
          rounded-xl px-5 py-4 shadow-2xl"
      >
        <p className="text-xs text-[var(--text-muted)] mb-1 font-medium tracking-wide uppercase">
          Step {activeStep.step} of {onboardingSteps.length}
        </p>
        <p className="text-[var(--cream)] text-sm mb-4 leading-relaxed">{activeStep.message}</p>
        <div className="flex items-center gap-3">
          {isOnCorrectRoute ? (
            <Button onClick={onNext} disabled={isPending} className="flex-1">
              {nextLabel}
            </Button>
          ) : (
            <Button
              onClick={() => navigate(activeStep.route)}
              disabled={isPending}
              className="flex-1"
            >
              Go to {locationLabel} →
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => skipTutorial()} disabled={isPending}>
            Skip
          </Button>
        </div>
      </div>
    );
  }

  // ── SPOTLIGHT RING + TOOLTIP CARD (correct route, element found) ───────────
  // Position tooltip above or below the target element
  const tooltipBelow = targetRect.top < 160;
  const tooltipStyle: React.CSSProperties = {
    position: 'fixed',
    left: Math.max(8, Math.min(targetRect.left, window.innerWidth - 336)),
    ...(tooltipBelow
      ? { top: targetRect.bottom + ringPad + 8 }
      : { top: targetRect.top - ringPad - 8 - 120 }),
    width: 320,
    zIndex: 'var(--z-modal)' as unknown as number,
  };

  return (
    <>
      {/* Pulsing ring around target element */}
      <div style={ringAround(targetRect)} aria-hidden="true" />

      {/* Tooltip card */}
      <div
        style={tooltipStyle}
        className="bg-[var(--celestial-navy-900)] border border-[var(--celestial-primary)]
          rounded-xl px-4 py-3 shadow-2xl"
        role="dialog"
        aria-label={`Onboarding step ${activeStep.step} of ${onboardingSteps.length}`}
      >
        <p className="text-xs text-[var(--text-muted)] mb-1 font-medium tracking-wide uppercase">
          Step {activeStep.step} / {onboardingSteps.length}
        </p>
        <p className="text-[var(--cream)] text-sm mb-3 leading-relaxed">{activeStep.message}</p>
        <div className="flex items-center gap-3">
          <Button onClick={onNext} disabled={isPending} className="flex-1">
            {nextLabel}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => skipTutorial()} disabled={isPending}>
            Skip tutorial
          </Button>
        </div>
      </div>
    </>
  );
};

export default OnboardingSpotlight;
