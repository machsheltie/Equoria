/**
 * Legacy hub composition — the player's current home route in Equoria.
 *
 * The former Section 08 and direction-4 mockup are retired and are not design
 * authority. Treat this structure as migration state; PRODUCT.md, DESIGN.md,
 * DECISIONS.md, and the triggered design-system documents govern future work.
 *
 * Design-system migration (Equoria-o5hub.20): PageHeader + PageContainer,
 * Surface(interactive) horse/starter cards (local glass recipes removed),
 * shared EmptyState for the empty stable. The h1 stays "My Stable" — D-27
 * (DECISIONS.md §10) renames only /stable ("Stable") and /my-stable
 * ("Stable Profile"); the hub dashboard heading is the player's home and is
 * not part of the ratified rename.
 */

import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Sparkles, Star, Dumbbell, Trophy, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { NextActionsBar } from '@/components/hub/NextActionsBar';
import { GroomingReminder } from '@/components/hub/GroomingReminder';
import { NarrativeChip, deriveLatestChapter } from '@/components/hub/NarrativeChip';
import { useHorses } from '@/hooks/api/useHorses';
import { Button } from '@/components/ui/button';
import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Surface } from '@/components/ui/Surface';
import { Skeleton } from '@/components/ui/state';
import EmptyState from '@/components/ui/EmptyState';
import { ErrorCard } from '@/components/ui/ErrorCard';
import { HorsePicture } from '@/components/horse/HorsePicture';
import { getBreedName } from '@/lib/utils';
import { CooldownTimer } from '@/components/common/CooldownTimer';
import { CareChip } from '@/components/common/CareChip';
import { GoldBorderFrame } from '@/components/ui/GoldBorderFrame';
import {
  careChipStatus,
  horseNeedsCare,
  shodChipStatus,
  vettedChipStatus,
} from '@/lib/utils/care-status-utils';
import { trainingMarks } from '@/lib/utils/training-marks';
import { useReadyToTrainCount, useTrainableRows } from '@/hooks/api/useTraining';
import type { RosterTrainableHorse } from '@/lib/rosterStates';
import type { HorseCardData } from '@/lib/api-client';
import type { SimpleHorseStats } from '@/lib/api/types';
import { userMessageFor } from '@/lib/http/userMessage';

/**
 * Resolve a stat from the horse's flat stat columns. An absent stat is
 * null (rendered "—"), never 0 — a real zero stat must stay distinguishable
 * (Equoria-qqhwh).
 */
function getStat(horse: HorseCardData, stat: keyof SimpleHorseStats): number | null {
  return horse[stat] ?? null;
}

/* ─── Legacy route-local horse summary; not a reusable design pattern ─── */
function HorseCard({
  horse,
  trainable,
}: {
  horse: HorseCardData;
  trainable: RosterTrainableHorse | undefined;
}) {
  const breedName = getBreedName(horse.breed);
  const sex = horse.sex ?? '';
  const ageStr = horse.age != null ? `${horse.age} yrs` : '';
  const subtitle = [breedName, sex, ageStr].filter(Boolean).join(' · ');

  const stats = [
    { label: 'PRC', value: getStat(horse, 'precision') },
    { label: 'STR', value: getStat(horse, 'strength') },
    { label: 'SPD', value: getStat(horse, 'speed') },
    { label: 'AGI', value: getStat(horse, 'agility') },
    { label: 'INT', value: getStat(horse, 'intelligence') },
    { label: 'STA', value: getStat(horse, 'stamina') },
    { label: 'BAL', value: getStat(horse, 'balance') },
    { label: 'FLX', value: getStat(horse, 'flexibility') },
    { label: 'OBD', value: getStat(horse, 'obedience') },
    { label: 'FCS', value: getStat(horse, 'focus') },
  ];

  const training = trainingMarks(horse, trainable);

  // Equoria-55bo.6 — championship frame. `hasChampionship` is REAL
  // backend-derived data (>=1 actual 1st-place CompetitionResult, counted by
  // the GET /horses list serializer), NOT a hardcoded "featured" flag. Per
  // Spec 11.3.13 the ornate GoldBorderFrame is reserved for champions.
  const isChampion = horse.hasChampionship === true;

  // "Latest chapter" narrative (Equoria-pqzmf, Spec 11.3.12) — derived from
  // real per-horse HorseSummary fields, no extra requests. Stale (>7d) chips
  // fade to a quieter state per spec.
  const chapter = deriveLatestChapter({
    displayedHealth: horse.displayedHealth,
    healthStatus: horse.displayedHealth ?? horse.healthStatus,
    inFoalSinceDate: horse.inFoalSinceDate,
    lastFedDate: horse.lastFedDate,
    lastGroomed: horse.lastGroomed,
    lastShod: horse.lastShod,
    lastVettedDate: horse.lastVettedDate,
    trainingCooldown: typeof horse.trainingCooldown === 'string' ? horse.trainingCooldown : null,
    // Equoria-55bo.5: batched most-recent competition result (no N+1).
    latestEvent: horse.latestEvent ?? null,
  });

  const card = (
    /* Surface(interactive) — clickable repeated item: the ONLY variant with
       hover lift/glow (D-05). Replaces the local glass recipe + page-local
       backdrop-filter (single-blur rule, DECISIONS.md §4). p-0 because the
       card manages its own internal padding. */
    <Surface
      variant="interactive"
      as={Link}
      to={`/horses/${horse.id}`}
      className="p-0 overflow-hidden block group rounded-[var(--radius-lg)]"
      aria-label={`View ${horse.name}`}
      data-testid={`dashboard-horse-card-${horse.id}`}
    >
      {/* Top: portrait + info */}
      <div className="flex gap-4 p-4 pb-0">
        {/* No horse-wide level badge: a level exists only per discipline (owner
            ruling q227); the list never sent one (Equoria-49ouo). */}
        <HorsePicture imageUrl={horse.imageUrl} breed={breedName} alt={horse.name} size="home" />

        <div className="flex-1 min-w-0">
          <p
            className="text-[1.1rem] font-semibold text-[var(--text-primary)] truncate mb-0.5"
            style={{ fontFamily: 'var(--font-body)' }}
          >
            {horse.name}
          </p>
          <p className="text-[0.75rem] text-[var(--text-secondary)] truncate mb-1.5">{subtitle}</p>
          {/* Latest-chapter narrative (Equoria-pqzmf, Spec 11.3.12) — stale
              chapters fade per spec; read naturally by screen readers as
              part of the card content flow. */}
          {chapter && (
            <NarrativeChip
              text={chapter.text}
              variant={chapter.variant}
              className={chapter.stale ? 'opacity-60' : undefined}
            />
          )}
        </div>
      </div>

      {/* Stats — compact numeric grid, 5 per row */}
      <div className="grid grid-cols-5 gap-x-2 gap-y-1 px-4 pt-3">
        {stats.map((s) => (
          <div key={s.label} className="flex items-center justify-between">
            <span className="text-2xs text-[var(--text-secondary)] uppercase tracking-wider font-medium">
              {s.label}
            </span>
            <span className="text-[0.75rem] font-semibold text-[var(--text-primary)]">
              {s.value ?? '—'}
            </span>
          </div>
        ))}
      </div>

      {/* No trait chip: the list's single `trait` column is a dead legacy value
          that ignores reveal state; revealed traits show on the Genetics tab
          (Equoria-icfnx). */}

      {/* Inline cooldown timer (PRD Section 09: cooldown timers visible on card);
          none for a horse too young or retired. */}
      {training.timer && (
        <div className="px-4 pt-2">
          <CooldownTimer {...training.timer} label="Training" compact />
        </div>
      )}

      {/* Care strip: five marks are wider than a narrow card, so they wrap */}
      <div className="flex flex-wrap gap-1 px-3 py-3 mt-2 border-t border-[var(--glass-border)]">
        <CareChip label="Fed" status={careChipStatus(horse.lastFedDate, 1, 3)} />
        <CareChip label="Shod" status={shodChipStatus(horse)} />
        <CareChip label="Groomed" status={careChipStatus(horse.lastGroomed, 3, 7)} />
        <CareChip label="Vetted" status={vettedChipStatus(horse)} />
        <CareChip label={training.chip.label} status={training.chip.status} />
      </div>
    </Surface>
  );

  if (!isChampion) {
    return card;
  }

  // Champion (>=1 real 1st-place win): wrap in the ornate GoldBorderFrame per
  // Spec 11.3.13 so the dashboard champion card is visually highlighted.
  return (
    <div data-testid={`dashboard-horse-card-champion-frame-${horse.id}`}>
      <GoldBorderFrame className="rounded-[var(--radius-lg)]">{card}</GoldBorderFrame>
    </div>
  );
}

/* ─── Getting Started card (new players) ─────────────────────────────── */
function GettingStartedCard() {
  return (
    /* Surface(panel) replaces the local glass recipe; page-local
       backdrop-filter removed (single-blur rule, DECISIONS.md §4). */
    <Surface variant="panel" className="relative p-6 space-y-4 overflow-hidden">
      {/* Subtle gold glow accent — decorative non-text element (D-12 allows) */}
      <div
        className="absolute -top-20 -right-20 w-60 h-60 rounded-full pointer-events-none"
        aria-hidden="true"
        style={{
          background: 'radial-gradient(circle, rgba(200,168,78,0.1) 0%, transparent 70%)',
        }}
      />
      <div className="relative text-center">
        <div className="flex items-center justify-center gap-2 mb-2">
          <Sparkles className="w-5 h-5 text-[var(--gold-primary)]" />
          <h3 className="type-enchanted-accent text-[var(--gold-primary)]">
            Your Adventure Begins
          </h3>
        </div>
        <p className="text-sm text-role-primary leading-relaxed max-w-md mx-auto">
          Welcome to Equoria, rider. The stables are warm, the training grounds await, and the
          competition arena calls. Meet your first horse and begin forging a legacy among the stars.
        </p>
        {/* One gold primary per surface (D-08): Stable is primary, World secondary */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4">
          <Button asChild size="default">
            <Link to="/stable">Enter the Stable</Link>
          </Button>
          <Button asChild variant="secondary" size="default">
            <Link to="/world">Explore the World</Link>
          </Button>
        </div>
      </div>
    </Surface>
  );
}

/* ─── Day-One Getting Started (first hub visit after wizard completion) ── */
const starterActions = [
  {
    icon: <Dumbbell className="w-5 h-5" />,
    title: 'Train Your Horse',
    description: "Build your horse's score in a discipline of your choice",
    href: '/training',
  },
  {
    icon: <Trophy className="w-5 h-5" />,
    title: 'Enter a Competition',
    description: 'Test your horse against other riders',
    href: '/competitions',
  },
  {
    icon: <Star className="w-5 h-5" />,
    // Equoria-j765w.3: Groom Quarters hires and assigns grooms; the daily
    // Groom press lives on each horse's page, so this says what the page does.
    title: 'Hire a Groom',
    description: 'A groom cares for your horse each day you press Groom on its page',
    href: '/grooms',
  },
] as const;

interface DayOneGettingStartedProps {
  onDismiss: () => void;
}

function DayOneGettingStarted({ onDismiss }: DayOneGettingStartedProps) {
  return (
    <section aria-label="Getting started">
      <div className="flex items-center justify-between mb-3">
        <h2 className="type-label">Getting Started</h2>
        {/* Canonical Button (ghost) replaces the raw command button */}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onDismiss}
          aria-label="Dismiss getting started"
          className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          <X className="w-3 h-3" />
          Dismiss
        </Button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {starterActions.map((action) => (
          /* Surface(interactive) — clickable repeated item (hover affordance
             allowed only here, D-05); page-local backdrop-blur removed. */
          <Surface
            key={action.href}
            variant="interactive"
            as={Link}
            to={action.href}
            onClick={onDismiss}
            className="flex items-start gap-3 p-4"
          >
            <span className="rounded-[var(--radius-md)] p-2 text-[var(--gold-primary)] bg-[var(--btn-gold-bg)] flex-shrink-0">
              {action.icon}
            </span>
            <div>
              <p className="text-sm font-medium text-[var(--gold-light)] leading-snug">
                {action.title}
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                {action.description}
              </p>
            </div>
          </Surface>
        ))}
      </div>
    </section>
  );
}

/* ─── Main Hub ───────────────────────────────────────────────────────── */
const Index = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data: horses, isLoading: horsesLoading, isError, error, refetch } = useHorses();
  const isNewPlayer = !user?.completedOnboarding;
  const horseList = Array.isArray(horses) ? horses : [];
  // The roster size is UNKNOWN until the list has loaded: an empty `horseList`
  // also stands in for "still loading" and "failed", so the header must not
  // read it as a count (Equoria-pm0gu, doctrine §4).
  const rosterKnown = Array.isArray(horses);

  const [isDayOne, setIsDayOne] = useState(() => {
    try {
      return sessionStorage.getItem('equoria-day1') === '1';
    } catch {
      // swallowed-catch: storage-guard - blocked storage holds no first-day mark.
      return false;
    }
  });

  function dismissDayOne() {
    try {
      sessionStorage.removeItem('equoria-day1');
    } catch {
      /* noop */
    }
    setIsDayOne(false);
  }

  // Ready to train is the server's verdict (Equoria-aycdv): age 3-20, health, a
  // trainer and the cooldown. Unknown (null) while it loads or if it fails.
  const readyCount = useReadyToTrainCount(user?.id);
  // And each card's mark and countdown (Equoria-k219j): the same cached read.
  const trainableOf = useTrainableRows(user?.id);

  const needsCareCount = horseList.filter((h) => horseNeedsCare(h)).length;

  return (
    /* PageContainer full: the hub grid shares the shell with AsidePanel —
       the DashboardLayout shell owns the outer measure (DECISIONS.md §1). */
    <PageContainer variant="full" padded={false} className="py-6 space-y-6">
      {/* PageHeader (D-01) — replaces the local header recipe (text-shadow +
          inline font-family removed; typography via .type-page-title). */}
      <PageHeader
        title="My Stable"
        className="py-0 border-b-0"
        metadata={
          <p className="text-[0.85rem] text-[var(--text-secondary)]">
            <span className="text-[var(--gold-light)] font-semibold">
              {rosterKnown ? horseList.length : '—'}
            </span>
            {' horses'}
            {readyCount !== null && readyCount > 0 && (
              <>
                {' · '}
                <span className="text-[var(--gold-light)] font-semibold">{readyCount}</span>
                {' ready to train'}
              </>
            )}
            {needsCareCount > 0 && (
              <>
                {' · '}
                <span className="text-[var(--gold-light)] font-semibold">{needsCareCount}</span>
                {' need care'}
              </>
            )}
          </p>
        }
        actions={
          <Button asChild variant="secondary" size="sm">
            <Link to="/stable">View all</Link>
          </Button>
        }
      />

      {/* Next actions — pre-onboarding welcome, Day-1 guided mode, or live actions.
          The first two still name every horse that needs the vet (Equoria-iua97). */}
      {isNewPlayer ? (
        <>
          <NextActionsBar vetOnly />
          <GettingStartedCard />
        </>
      ) : isDayOne ? (
        <>
          <NextActionsBar vetOnly />
          <DayOneGettingStarted onDismiss={dismissDayOne} />
        </>
      ) : (
        <>
          <NextActionsBar />
          {/* Tonight's grooming: horses not yet groomed today, each opening its
              Care area (Equoria-akwyn, owner ruling q67). */}
          <GroomingReminder />
        </>
      )}

      {/* Horse grid — 250px min-width per card, auto-fill for responsive 3-col on laptop */}
      <section aria-label="Your horses">
        {horsesLoading ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-5">
            {/* Shared Skeleton primitive (D-15) — replaces the local animate-pulse recipe */}
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <Skeleton.Rect key={i} className="h-64" rounded="lg" />
            ))}
          </div>
        ) : isError ? (
          <ErrorCard
            title="Unable to Load Horses"
            message={userMessageFor(error).message}
            onRetry={() => refetch()}
          />
        ) : horseList.length === 0 ? (
          /* Shared EmptyState (D-17) — replaces the local empty-state recipe */
          <Surface variant="panel" className="p-2">
            <EmptyState
              variant="first-use"
              icon={<Star className="w-8 h-8" />}
              title="Your stable is empty"
              description="Visit the stable to meet your first horse."
              primaryAction={{ label: 'Go to Stable', onClick: () => navigate('/stable') }}
            />
          </Surface>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-5">
            {horseList.slice(0, 12).map((horse) => (
              <HorseCard key={horse.id} horse={horse} trainable={trainableOf(horse.id)} />
            ))}
          </div>
        )}
      </section>
    </PageContainer>
  );
};

export default Index;
