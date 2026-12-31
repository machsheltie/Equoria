/**
 * OnboardingPage — Celestial Night Rebuild (Epic 25-2)
 *
 * New-player wizard, fully restyled to Celestial Night.
 * PageBackground visible behind the wizard panel.
 *
 * Steps:
 *   welcome  — atmospheric intro
 *   avatar   — the dressing room, pre-dressed so one click continues (owner ruling
 *              Q-DESK-607, Equoria-e31ko.1). Only present once the dressing room is
 *              open; before that the wizard has the three steps it always had.
 *   horse    — breed dropdown, gender, name (all required)
 *   ready    — stable preview + CTA to start guided tour
 *
 * Registration creates the starter horse. On completion this page calls
 * POST /api/v1/auth/advance-onboarding to customize that starter horse, then
 * navigates to /stable so the tester sees their persisted horse.
 */

import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Sparkles, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { authApi } from '@/lib/api-client';
import { askWhetherThere, commitProfile } from '@/lib/utils/profileCache';
import { mustOnboard } from '@/lib/utils/mustOnboard';
import type { User } from '@/hooks/useAuth';
import { onboardingHorseKey, onboardingStepKey, onboardingWriteGuard } from '@/lib/rosterPlace';
import { usePageBackground } from '@/components/layout/PageBackground';
import {
  BreedSelector,
  BreedSelectorSkeleton,
  type BreedSelectionValue,
  type Gender,
} from '@/components/onboarding/BreedSelector';
import { HorsePicture } from '@/components/horse/HorsePicture';
import { useBreeds } from '@/hooks/api/useBreeds';
import { InlineError } from '@/components/ui/state/InlineError';
import { horseNameRejection, horseNameRejectionCopy } from '@/lib/horseNamePolicy';
import { userMessageFor } from '@/lib/http/userMessage';
import { SectionLoading } from '@/components/ui/state';
import { AvatarStep } from '@/components/avatar/OnboardingAvatarStep';
import { useAvatarCatalog, useRoomOnProfile } from '@/hooks/api/useAvatar';

// ── Step definitions ───────────────────────────────────────────────────────────

type StepId = 'welcome' | 'avatar' | 'horse' | 'ready';

const stepCopy: Record<StepId, { title: string; subtitle: string }> = {
  welcome: { title: 'Welcome to Equoria', subtitle: 'Your horse breeding adventure begins' },
  avatar: {
    title: 'Who Rides Into Equoria?',
    subtitle: 'Your rider is already dressed. Change anything, or carry on',
  },
  horse: {
    title: 'Choose Your Horse',
    subtitle: "Pick your first horse's name and gender, and select a breed",
  },
  ready: { title: "You're Ready!", subtitle: 'Your stable awaits' },
};

const stepOrderWithoutAvatar: StepId[] = ['welcome', 'horse', 'ready'];
const stepOrderWithAvatar: StepId[] = ['welcome', 'avatar', 'horse', 'ready'];

// ── Step 0: Welcome ────────────────────────────────────────────────────────────

const WelcomeStep: React.FC = () => (
  <div className="text-center space-y-6">
    {/* Horse image — 250px desktop, scales down on mobile */}
    <div className="flex items-center justify-center">
      <img
        src="/images/horses/loadhorse.png"
        alt="Welcome horse"
        className="rounded-xl object-contain w-40 h-40 sm:w-[250px] sm:h-[250px]"
      />
    </div>

    <div>
      <h2
        className="text-sm text-[var(--alpha-cream-80)] font-[var(--font-body)] mb-2"
        style={{ textShadow: '0 1px 6px rgba(0,0,0,1), 0 0 20px rgba(0,0,0,0.9)' }}
      >
        Welcome to the world of horse breeding
      </h2>
      <p className="text-[var(--text-muted)] text-sm leading-relaxed max-w-sm mx-auto font-[var(--font-body)]">
        In Equoria you breed, train, and compete horses across disciplines — from Dressage to
        Western Pleasure to Racing and Saddleseat... and everything in between! Every horse is
        unique, with traits and genetics that shape its destiny.
      </p>
    </div>

    {/* Feature images — 100px desktop, scale down on mobile */}
    <div className="grid grid-cols-3 gap-3">
      {[
        { src: '/images/horses/genetics.png', alt: 'Breed unique genetics' },
        { src: '/images/horses/wincompetitions.png', alt: 'Win competitions' },
        { src: '/images/horses/train.png', alt: 'Train & master skills' },
      ].map(({ src, alt }) => (
        <div key={alt} className="flex items-center justify-center">
          <img
            src={src}
            alt={alt}
            className="rounded-xl object-contain w-16 h-16 sm:w-[100px] sm:h-[100px]"
          />
        </div>
      ))}
    </div>
  </div>
);

// ── Step 1: Choose Your Horse ──────────────────────────────────────────────────

interface HorseStepProps {
  selection: Partial<BreedSelectionValue>;
  onChange: (_v: Partial<BreedSelectionValue>) => void;
}

const HorseStep: React.FC<HorseStepProps> = ({ selection, onChange }) => {
  const { data: breeds, isLoading, isError, refetch, isFetching } = useBreeds();

  return (
    <div className="space-y-5">
      {/* Horse image — responsive */}
      <div className="flex items-center justify-center">
        <img
          src="/images/horses/onboardhorse.png"
          alt="Your future horse"
          className="rounded-xl object-contain w-[160px] h-[129px] sm:w-[248px] sm:h-[200px]"
        />
      </div>

      {/* Real BreedSelector (Equoria-zanq, Spec 11.3.4) — grid/list, lore,
          gender, name, radiogroup + arrow-key nav (no breed stat bars: owner
          ruling 2026-10-29 q292). Replaces the prior plain <select>. */}
      {isLoading ? (
        <BreedSelectorSkeleton viewMode="grid" />
      ) : isError || !breeds ? (
        <div className="flex flex-col items-center gap-3 py-6">
          <InlineError message="Couldn't load the breeds." />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            pending={isFetching}
          >
            Try again
          </Button>
        </div>
      ) : (
        <BreedSelector breeds={breeds} value={selection} onChange={onChange} />
      )}
    </div>
  );
};

// ── Step 2: Ready ──────────────────────────────────────────────────────────────

interface ReadyStepProps {
  horseName: string;
  breedName: string;
  gender: Gender | undefined;
}

const ReadyStep: React.FC<ReadyStepProps> = ({ horseName, breedName, gender }) => (
  <div className="text-center space-y-5">
    {/* Breed-specific horse image */}
    <div className="flex items-center justify-center">
      <HorsePicture
        imageUrl={null}
        breed={breedName}
        alt={horseName || 'Your new horse'}
        size="birth"
      />
    </div>

    {/* Horse details */}
    {horseName && (
      <div className="inline-flex flex-col items-center gap-1 px-5 py-3 rounded-[var(--radius-xl)] bg-[var(--alpha-gold-primary-10)] border border-[var(--alpha-gold-ember-25)] shadow-[0_0_18px_var(--alpha-gold-primary-8)]">
        <span
          className="text-base font-bold text-[var(--gold-400)]"
          style={{ fontFamily: 'var(--font-body)' }}
        >
          {horseName}
        </span>
        {(breedName || gender) && (
          <span className="text-xs text-[var(--text-muted)] font-[var(--font-body)]">
            {[gender, breedName].filter(Boolean).join(' · ')}
          </span>
        )}
      </div>
    )}

    <div>
      <h2
        className="text-lg font-bold text-[var(--cream)] mb-2"
        style={{ fontFamily: 'var(--font-body)' }}
      >
        Your stable awaits
      </h2>
      <p className="text-[var(--text-muted)] text-sm leading-relaxed max-w-sm mx-auto font-[var(--font-body)]">
        Head to your Stable to view your first horse, then visit the Tack Shop to equip it. A guided
        tour will show you the way — your legend begins now.
      </p>
    </div>

    {/* Next steps */}
    <ul className="space-y-3 text-sm text-left">
      {[
        {
          img: '/images/horses/stableicon.png',
          label: 'View your horse in the stable',
        },
        {
          img: '/images/horses/inventoryicon.png',
          label: 'Equip saddle & bridle',
        },
        {
          img: '/images/horses/showicon.png',
          label: 'Enter your first show',
        },
      ].map(({ img, label }) => (
        <li
          key={label}
          className="flex items-center gap-3 px-3 py-2 rounded-xl bg-[rgba(10,22,50,0.5)] border border-[rgba(100,130,165,0.15)]"
        >
          <img
            src={img}
            alt=""
            className="flex-shrink-0 object-contain w-8 h-8 sm:w-[50px] sm:h-[50px]"
          />
          <div>
            <span className="text-[var(--alpha-cream-80)] font-[var(--font-body)]">{label}</span>
          </div>
        </li>
      ))}
    </ul>
  </div>
);

// ── OnboardingPage ─────────────────────────────────────────────────────────────

/** How long a Continue on the welcome waits for the dressing-room answer. */
const catalogWaitMs = 3000;

const legacyStepIds: StepId[] = ['welcome', 'horse', 'ready'];

/** A saved step is its id; the numbers older sessions saved are the three-step order. */
function loadSavedStep(): StepId {
  try {
    const saved = sessionStorage.getItem(onboardingStepKey);
    if (saved && Object.prototype.hasOwnProperty.call(stepCopy, saved)) return saved as StepId;
    if (saved && /^\d+$/.test(saved)) {
      return legacyStepIds[Math.min(Number(saved), legacyStepIds.length - 1)];
    }
    return 'welcome';
  } catch {
    return 'welcome';
  }
}

function loadSavedHorse(): Partial<BreedSelectionValue> {
  try {
    const saved = sessionStorage.getItem(onboardingHorseKey);
    return saved ? JSON.parse(saved) : {};
  } catch {
    return {};
  }
}

const OnboardingPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [stillOwnsProgress] = useState(onboardingWriteGuard);
  const [savedStep, setSavedStep] = useState<StepId>(loadSavedStep);
  // Equoria-gjkrh: a room the profile says is shut has no catalog to ask for.
  const catalog = useAvatarCatalog(useRoomOnProfile().said !== false);
  const avatarCatalog = catalog.data?.ready === true ? catalog.data : null;
  // A player who refreshed on the avatar step waits for the catalog to answer rather
  // than being dropped on the horse step.
  const waitingForRoom = savedStep === 'avatar' && catalog.isLoading;
  const [horseSelection, setHorseSelection] =
    useState<Partial<BreedSelectionValue>>(loadSavedHorse);
  // Equoria-zalyb: the starter horse's name now meets the shared name policy, so
  // a refusal is a thing this page has to SAY. It says it here, beside the
  // control that failed — not in a toast that disappears while she is still
  // reading it (FRONTEND_ASYNC_STATE_DOCTRINE §3).
  const [submitError, setSubmitError] = useState<string | null>(null);

  // A new step unmounts the pressed button: focus moves to the new heading.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef<StepId | null>(null);

  // Leaving the welcome before the catalog answers would skip a step about to appear:
  // she moves on when it answers, or after a short wait so a failing one never holds her.
  const [leaveQueued, setLeaveQueued] = useState(false);

  function advanceStep(nextStep: StepId) {
    setSavedStep(nextStep);
    if (!stillOwnsProgress()) return;
    try {
      sessionStorage.setItem(onboardingStepKey, nextStep);
    } catch {
      /* noop */
    }
  }

  function updateHorse(value: Partial<BreedSelectionValue>) {
    setHorseSelection(value);
    if (!stillOwnsProgress()) return;
    try {
      sessionStorage.setItem(onboardingHorseKey, JSON.stringify(value));
    } catch {
      /* noop */
    }
  }

  function clearOnboardingStorage() {
    try {
      sessionStorage.removeItem(onboardingStepKey);
      sessionStorage.removeItem(onboardingHorseKey);
    } catch {
      /* noop */
    }
  }

  /** The wizard is done: nothing of it is kept, and she goes to her stable. */
  function enterStable(firstDay: boolean) {
    queryClient.invalidateQueries({ queryKey: ['horses'] });
    clearOnboardingStorage();
    // Signal hub dashboard to show Day-1 guided mode on first visit
    if (firstDay) {
      try {
        sessionStorage.setItem('equoria-day1', '1');
      } catch {
        /* noop */
      }
    }
    // q173: arriving at the stable, with the guided tour, is the welcome. No pop-up.
    navigate('/', { replace: true });
  }

  const completeMutation = useMutation({
    mutationFn: () =>
      authApi.advanceOnboarding({
        horseName: horseSelection.horseName?.trim(),
        breedId: horseSelection.breedId,
        gender: horseSelection.gender,
      }),
    onSuccess: async (result) => {
      if (!stillOwnsProgress()) return;
      // Owner ruling 2026-09-30 (Equoria-bvddn.31): finishing the wizard hands the
      // player into the guided spotlight tour, so the server answers step 1 /
      // completed false. Write exactly what the mutation returned (merged into
      // the cached user, never replacing it) so the spotlight appears immediately,
      // and before leaving, or OnboardingGuard sends her back here.
      const written = await commitProfile(
        queryClient,
        { completedOnboarding: result.completed, onboardingStep: result.step },
        stillOwnsProgress
      );
      if (!written) return;
      enterStable(true);
    },
    onError: async (error) => {
      // A 400 is attributed to the NAME only when the name we are about to send
      // actually breaks the rule. The endpoint has other 400s (a breed that no
      // longer exists, a missing gender), and telling her about the "<"
      // character when the breed lookup failed would be a worse lie than the
      // silent truncation this ruling removed. Everything else goes through the
      // shared taxonomy; the server's own string is never rendered (§4).
      const statusCode =
        typeof error === 'object' && error !== null && 'statusCode' in error
          ? (error as { statusCode?: number }).statusCode
          : undefined;
      const typedName = (horseSelection.horseName ?? '').trim();
      const nameRejection = horseNameRejection(typedName);
      const refusal =
        statusCode === 400 && nameRejection !== null
          ? horseNameRejectionCopy(nameRejection, typedName)
          : userMessageFor(error).message;
      // Equoria-drx85: a 409 may mean she finished the wizard in another tab. Her profile
      // decides, not the status; the button stays busy until it has answered.
      if (statusCode === 409) {
        await askWhetherThere(queryClient, (user) => !mustOnboard(user)).catch(() =>
          setSubmitError(refusal)
        );
        if (!stillOwnsProgress()) return;
        const user = queryClient.getQueryData<{ user?: User }>(['profile'])?.user;
        if (user && !mustOnboard(user)) {
          // A tour already ended means her first day was in the other tab.
          enterStable(!user.completedOnboarding);
          return;
        }
      }
      setSubmitError(refusal);
    },
  });

  const steps = avatarCatalog || waitingForRoom ? stepOrderWithAvatar : stepOrderWithoutAvatar;
  // The avatar step only exists while the dressing room is open.
  const currentId: StepId =
    savedStep === 'avatar' && !avatarCatalog && !waitingForRoom ? 'horse' : savedStep;
  const currentStep = steps.indexOf(currentId);
  const totalSteps = steps.length;
  const isLastStep = currentId === 'ready';
  const step = stepCopy[currentId];
  const nextId = steps[currentStep + 1];

  // The horse step requires breed, gender, and a non-empty name
  const isHorseStepComplete =
    !!horseSelection.breedId && !!horseSelection.gender && !!horseSelection.horseName?.trim();

  const canProceed = currentId !== 'horse' || isHorseStepComplete;

  useEffect(() => {
    if (!leaveQueued) return;
    const go = () => {
      setLeaveQueued(false);
      advanceStep(steps[1]);
    };
    if (!catalog.isLoading) return go();
    const timer = setTimeout(go, catalogWaitMs);
    return () => clearTimeout(timer);
    // advanceStep only sets state and sessionStorage, so it is left out on purpose: listing
    // it would restart the timer on every render. `steps` is one of two fixed arrays.
  }, [leaveQueued, catalog.isLoading, steps]);

  useEffect(() => {
    if (shownStep.current !== null && shownStep.current !== currentId) {
      headingRef.current?.focus();
    }
    shownStep.current = currentId;
  }, [currentId]);

  function leaveWelcome() {
    if (catalog.isLoading) setLeaveQueued(true);
    else advanceStep(nextId);
  }

  function handleNext() {
    if (!canProceed) return;
    if (currentId === 'welcome') {
      leaveWelcome();
      return;
    }

    // Hold her at the step where the name lives rather than letting her walk two
    // screens forward and be refused at the end of onboarding.
    if (currentId === 'horse') {
      const rejection = horseNameRejection((horseSelection.horseName ?? '').trim());
      if (rejection !== null) {
        setSubmitError(horseNameRejectionCopy(rejection, (horseSelection.horseName ?? '').trim()));
        return;
      }
    }

    setSubmitError(null);
    if (isLastStep) {
      if (stillOwnsProgress()) completeMutation.mutate();
    } else {
      advanceStep(nextId);
    }
  }

  const bgStyle = usePageBackground({ scene: 'default' });
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center p-4 relative"
      style={bgStyle}
    >
      <div className="w-full max-w-md relative z-10">
        {/* Progress indicator — a stepper, not tabs. The dots are decorative
            (aria-hidden); progress is exposed to AT via a progressbar on the
            container, mirroring the visible "Step X of Y" text below. */}
        <div
          className="flex justify-center gap-2 mb-6"
          role="progressbar"
          aria-label="Onboarding progress"
          aria-valuemin={1}
          aria-valuemax={totalSteps}
          aria-valuenow={currentStep + 1}
          aria-valuetext={`Step ${currentStep + 1} of ${totalSteps}: ${step.title}`}
        >
          {steps.map((id, i) => (
            <div
              key={id}
              aria-hidden="true"
              className={[
                'h-1.5 rounded-full transition-all duration-300',
                i === currentStep
                  ? 'w-8 bg-[var(--gold-400)]'
                  : i < currentStep
                    ? 'w-1.5 bg-[var(--alpha-gold-ember-45)]'
                    : 'w-1.5 bg-[rgba(100,130,165,0.25)]',
              ].join(' ')}
            />
          ))}
        </div>

        {/* Main card */}
        <div className="glass-panel-heavy rounded-[var(--radius-xl)] p-6 shadow-2xl border border-[var(--alpha-gold-ember-18)]">
          {/* Header — matches PageHero title/subtitle styling */}
          <div className="text-center mb-5">
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="type-ceremonial-title text-2xl sm:text-3xl text-[var(--gold-400)]"
              style={{
                textShadow:
                  '0 1px 6px rgba(0,0,0,1), 0 0 20px rgba(0,0,0,0.9), 0 0 30px var(--alpha-gold-ember-30)',
              }}
            >
              {step.title}
            </h1>
            <p
              className="mt-1 text-sm text-[var(--alpha-cream-80)] font-[var(--font-body)]"
              style={{ textShadow: '0 1px 6px rgba(0,0,0,1), 0 0 20px rgba(0,0,0,0.9)' }}
            >
              {step.subtitle}
            </p>
            <p
              className="mt-2 text-sm text-[var(--alpha-cream-80)] font-[var(--font-body)]"
              style={{ textShadow: '0 1px 6px rgba(0,0,0,1), 0 0 20px rgba(0,0,0,0.9)' }}
            >
              Step {currentStep + 1} of {totalSteps}
            </p>
          </div>

          {/* Step content (stepper panel — not a tabpanel; the stepper has no
              operable tabs, so role=tabpanel would be invalid ARIA). */}
          <div className="mb-6" aria-label={step.title}>
            {waitingForRoom && <SectionLoading label="Opening the dressing room" />}
            {currentId === 'welcome' && <WelcomeStep />}
            {currentId === 'avatar' && avatarCatalog && (
              <AvatarStep catalog={avatarCatalog} onDone={() => advanceStep('horse')} />
            )}
            {currentId === 'horse' && (
              <HorseStep selection={horseSelection} onChange={updateHorse} />
            )}
            {currentId === 'ready' && (
              <ReadyStep
                horseName={horseSelection.horseName ?? ''}
                breedName={horseSelection.breedName ?? ''}
                gender={horseSelection.gender}
              />
            )}
          </div>

          {/* CTA — gold Button component */}
          {/* The avatar step has its own Continue (it saves the look); the wizard's
              button would skip the save, so it is not offered there. */}
          {currentId !== 'avatar' && (
            <Button
              onClick={handleNext}
              disabled={completeMutation.isPending || !canProceed || leaveQueued}
              data-testid="onboarding-next"
              size="lg"
              className="w-full"
            >
              {leaveQueued ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  One moment…
                </>
              ) : completeMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Starting your journey…
                </>
              ) : isLastStep ? (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  Let&apos;s Go!
                </>
              ) : (
                <>
                  Continue
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </Button>
          )}

          {submitError && (
            <p className="mt-3 flex justify-center">
              <InlineError message={submitError} />
            </p>
          )}

          {/* Skip intro link — skips the welcome step and goes on to the next one */}
          {currentId === 'welcome' && (
            <p className="text-center mt-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={leaveWelcome}
                disabled={leaveQueued}
                data-testid="onboarding-skip"
              >
                Skip intro
              </Button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default OnboardingPage;
