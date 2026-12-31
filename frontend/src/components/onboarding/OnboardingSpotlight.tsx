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
 *   - When on wrong route or target not found: renders a floating guide card with navigation
 *   - "Next →" advances step; "Skip tutorial" calls complete-onboarding immediately
 *   - The server completes onboarding when the tour reaches step 10. So "Next →"
 *     on card 9 only reveals card 10 here, and card 10's "Finish!" makes that
 *     last advance (Equoria-hlo5x: the advance from card 9 used to close the
 *     tour before card 10 was ever seen).
 */

import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router';
import { useAuth } from '@/contexts/AuthContext';
import { useAdvanceOnboarding, useCompleteOnboarding } from '@/hooks/api/useOnboarding';
import { Button } from '@/components/ui/button';
import { useBackClosesDialog } from '@/hooks/useBackClosesDialog';
import { isWelcomePending } from './welcomePending';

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

const OnboardingSpotlight: React.FC = () => {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { mutate: advanceStep, isPending: isAdvancing } = useAdvanceOnboarding();
  const { mutate: skipTutorial, isPending: isSkipping } = useCompleteOnboarding();
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [windowSize, setWindowSize] = useState({ w: window.innerWidth, h: window.innerHeight });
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
  const skipOnBack = useCallback(() => skipTutorial(), [skipTutorial]);
  const spotlightShown =
    isActive &&
    activeStep !== null &&
    targetRect !== null &&
    location.pathname === activeStep.route;
  useBackClosesDialog(spotlightShown, skipOnBack);

  useEffect(() => {
    if (!isActive) return;
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isActive, handleKeyDown]);

  // Re-query target element whenever route or active step changes
  useEffect(() => {
    if (!isActive || !activeStep) {
      setTargetRect(null);
      return;
    }

    // Small delay to allow page content to mount after navigation
    const timer = setTimeout(() => {
      const el = document.querySelector(`[data-onboarding-target="${activeStep.highlightTarget}"]`);
      setTargetRect(el ? el.getBoundingClientRect() : null);
    }, 150);

    return () => clearTimeout(timer);
  }, [location.pathname, activeStep, isActive]);

  // Keep ring position up-to-date on scroll/resize
  useEffect(() => {
    if (!isActive || !activeStep) return;

    const refresh = () => {
      const el = document.querySelector(`[data-onboarding-target="${activeStep.highlightTarget}"]`);
      if (el) {
        setTargetRect(el.getBoundingClientRect());
      }
      setWindowSize({ w: window.innerWidth, h: window.innerHeight });
    };

    // The scroll of a box inside the page does not rise to the window: hear it on the way down.
    const scrolls = { passive: true, capture: true };
    window.addEventListener('scroll', refresh, scrolls);
    window.addEventListener('resize', refresh, { passive: true });
    return () => {
      window.removeEventListener('scroll', refresh, scrolls);
      window.removeEventListener('resize', refresh);
    };
  }, [isActive, activeStep]);

  if (!isActive || !activeStep) return null;

  // Suppress unused variable warning — windowSize triggers re-render on resize
  void windowSize;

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
  const ringPad = 6;
  const ringStyle: React.CSSProperties = {
    position: 'fixed',
    top: targetRect.top - ringPad,
    left: targetRect.left - ringPad,
    width: targetRect.width + ringPad * 2,
    height: targetRect.height + ringPad * 2,
    borderRadius: 'var(--radius-md)',
    pointerEvents: 'none',
    animation: 'onboarding-ring-pulse 1.8s ease-in-out infinite',
    zIndex: 'var(--z-dropdown)' as unknown as number, // just below the tooltip card
  };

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
      <div style={ringStyle} aria-hidden="true" />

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
