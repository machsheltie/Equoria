/**
 * TrainerPage — one trainer, reached by clicking the trainer wherever it is listed
 * (Equoria-r8a6h, owner ruling q82 2026-10-26).
 *
 * Two routes share it: /trainers/:trainerId for a trainer the player has hired, and
 * /trainers/offers/:marketplaceId for a candidate on the marketplace. It shows the
 * trainer's skill level, personality, speciality and per-session fee, and the
 * "Assign Trainer" action: for a candidate that hires and assigns in one step
 * (Equoria-1poxi); for a hired trainer it assigns to a horse. Trainer fit stays
 * "Coming soon", and trainers have no XP (they are fixed staff, owner ruling 2026-10-21).
 */

import React, { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { GraduationCap } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useHorses } from '@/hooks/api/useHorses';
import { useIsMutatingNow } from '@/hooks/api/useMutatingNow';
import {
  trainerKeys,
  useAssignTrainer,
  useHireTrainer,
  useTrainerAssignments,
  useTrainerMarketplace,
  useUserTrainers,
  type MarketplaceTrainer,
} from '@/hooks/api/useTrainers';
import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Surface } from '@/components/ui/Surface';
import { Button } from '@/components/ui/button';
import { WholeNameSelect } from '@/components/ui/form';
import Currency from '@/components/ui/Currency';
import EmptyState from '@/components/ui/EmptyState';
import { SectionLoading, ErrorState, InlineError } from '@/components/ui/state';
import {
  GameDialog,
  GameDialogContent,
  GameDialogHeader,
  GameDialogTitle,
  GameDialogBody,
  GameDialogFooter,
} from '@/components/ui/game/GameDialog';
import TrainerPersonalityBadge, {
  getTrainerPersonalityInfo,
} from '@/components/trainer/TrainerPersonalityBadge';
import { isTooOldToTrain } from '@/lib/horseAgePolicy';
import { horseNotYoursWords, trainerHorseNote } from '@/lib/utils/trainerHorseNote';
import { useCameFromHorse } from '@/hooks/useCameFromHorse';
import BackToHorse from '@/components/common/BackToHorse';
import ListReloadNotice from '@/components/common/ListReloadNotice';
import StaffAssignedNews from '@/components/common/StaffAssignedNews';
import { userMessageFor } from '@/lib/http/userMessage';
import {
  actionMessageFor,
  assignStaffRefusalCodes,
  assignStaffRefused,
  hireRefusalCodes,
  hireRefused,
} from '@/lib/http/actionMessage';
import StaffLevelStars from '@/components/common/StaffLevelStars';
import { staffLevelLabel } from '@/lib/staffLevels';
import { disciplineLabel } from '@/lib/utils/training-utils';
import '@/styles/trainerHorses.css';

/** What the page shows of one trainer, whether hired or on offer. */
interface TrainerView {
  name: string;
  starLevel?: string;
  personality: string;
  /** Sent only for an Expert (q278). */
  speciality?: string;
  sessionRate: number;
  bio?: string;
  /** Hired trainers only. */
  careerWeeks?: number;
  retired?: boolean;
}

const TrainerPage: React.FC = () => {
  const { trainerId, marketplaceId } = useParams();
  // The horse in the address stays in every link; one that is not hers is not trained here.
  const { horseId: cameFromId, state: horseState, backTo } = useCameFromHorse();
  const horseNotYours = horseState === 'notYours';
  const viewedHorseId = horseNotYours ? undefined : cameFromId;
  const { user } = useAuth();

  const hired = useUserTrainers(marketplaceId ? '' : (user?.id ?? ''));
  const offers = useTrainerMarketplace({ enabled: Boolean(marketplaceId) });
  const { data: horses } = useHorses();
  const assignments = useTrainerAssignments();
  const hireMutation = useHireTrainer();
  const assignMutation = useAssignTrainer();
  // Also a hire started from a dialog since closed, or before this page was left.
  const queryClient = useQueryClient();
  const hirePending = useIsMutatingNow(trainerKeys.hire());

  const [dialogOpen, setDialogOpen] = useState(false);
  const [pickedHorseId, setPickedHorseId] = useState('');
  const [assignedHorseId, setAssignedHorseId] = useState<number | null>(null);
  // The offer being hired: it leaves the list at once, and the page still names them.
  const [hiredOffer, setHiredOffer] = useState<MarketplaceTrainer | null>(null);

  const query = marketplaceId ? offers : hired;
  const hiredTrainer = trainerId
    ? (hired.data ?? []).find((t) => String(t.id) === trainerId)
    : undefined;
  const offer = marketplaceId
    ? ((offers.data?.trainers ?? []).find((t) => t.marketplaceId === marketplaceId) ??
      (hireMutation.isPending || assignedHorseId !== null ? hiredOffer : undefined))
    : undefined;

  const trainer: TrainerView | null = hiredTrainer
    ? {
        name: hiredTrainer.name ?? `${hiredTrainer.firstName} ${hiredTrainer.lastName}`,
        starLevel: hiredTrainer.starLevel,
        personality: hiredTrainer.personality,
        speciality: hiredTrainer.speciality,
        sessionRate: hiredTrainer.sessionRate,
        bio: hiredTrainer.bio,
        careerWeeks: hiredTrainer.careerWeeks,
        retired: hiredTrainer.retired,
      }
    : offer
      ? {
          name: `${offer.firstName} ${offer.lastName}`,
          starLevel: offer.starLevel,
          personality: offer.personality,
          speciality: offer.speciality,
          sessionRate: offer.sessionRate,
          bio: offer.bio,
        }
      : null;

  const horseToAssign = viewedHorseId ?? (pickedHorseId ? Number(pickedHorseId) : null);
  const assignedHorseName = (horses ?? []).find((h) => h.id === assignedHorseId)?.name;
  const viewedHorseName = (horses ?? []).find((h) => h.id === viewedHorseId)?.name;
  const pending = marketplaceId ? hirePending : assignMutation.isPending;
  const refusal = marketplaceId
    ? hireMutation.isError
      ? actionMessageFor(hireMutation.error, hireRefused, {
          ...assignStaffRefusalCodes(hireMutation.error),
          ...hireRefusalCodes('trainer'),
        })
      : null
    : assignMutation.isError
      ? actionMessageFor(
          assignMutation.error,
          assignStaffRefused,
          assignStaffRefusalCodes(assignMutation.error)
        )
      : null;

  const noteFor = (horseId: number) =>
    trainerHorseNote(assignments.data ?? [], horseId, hiredTrainer?.id);
  // Never replaced silently: until it is known who trains the horse the button is off, and
  // when that could not be read the page says so and lets her decide (Equoria-hxt2t).
  const checking = horseToAssign !== null && assignments.isPending;
  const checkFailed = horseToAssign !== null && assignments.isError;
  const chosenNote = horseToAssign === null || checkFailed ? null : noteFor(horseToAssign);
  const noteRef = useRef<HTMLParagraphElement>(null);

  const openDialog = () => {
    hireMutation.reset();
    assignMutation.reset();
    setPickedHorseId('');
    setDialogOpen(true);
  };

  const confirm = () => {
    if (horseToAssign === null) return;
    const done = () => {
      setDialogOpen(false);
      setAssignedHorseId(horseToAssign);
    };
    if (marketplaceId) {
      // Asked of the cache: a second press can come before the redraw (Equoria-4ixyu.3).
      if (queryClient.isMutating({ mutationKey: trainerKeys.hire() }) > 0) return;
      setHiredOffer(offer ?? null);
      hireMutation.mutate({ marketplaceId, horseId: horseToAssign }, { onSuccess: done });
    } else if (hiredTrainer) {
      assignMutation.mutate(
        { trainerId: hiredTrainer.id, horseId: horseToAssign },
        { onSuccess: done }
      );
    }
  };

  const crumbs = (
    <nav aria-label="Breadcrumb" className="staff-crumbs">
      <Link to="/world" className="hover:text-[var(--text-primary)] transition-colors">
        World
      </Link>
      <span aria-hidden="true">/</span>
      <Link
        to={`/trainers${cameFromId ? `?horseId=${cameFromId}` : ''}`}
        className="hover:text-[var(--text-primary)] transition-colors"
      >
        Trainers
      </Link>
      <span aria-hidden="true">/</span>
      <span className="text-[var(--text-primary)]">{trainer?.name ?? 'Trainer'}</span>
    </nav>
  );

  // After a successful assignment the offer has left the marketplace, so the
  // confirmation stands on its own rather than falling through to "not found".
  if (assignedHorseId !== null) {
    return (
      <PageContainer variant="wide" padded={false} className="pb-8">
        <PageHeader
          title={trainer?.name ?? 'Trainer'}
          icon={<GraduationCap className="w-6 h-6 text-[var(--gold-400)]" />}
          breadcrumbs={crumbs}
        />
        <Surface variant="panel" className="mt-6" data-testid="trainer-assigned">
          <StaffAssignedNews
            words={`${trainer?.name ?? 'The trainer'} now trains ${assignedHorseName || 'your horse'}.`}
            backTo={{ id: assignedHorseId, name: assignedHorseName || undefined }}
          />
        </Surface>
      </PageContainer>
    );
  }

  const personality = trainer ? getTrainerPersonalityInfo(trainer.personality) : null;
  const specialityKnown =
    trainer !== null &&
    trainer.starLevel === 'expert' &&
    (trainer.speciality ?? '').trim().length > 0;

  return (
    <PageContainer variant="wide" padded={false} className="pb-8">
      <PageHeader
        title={trainer?.name ?? 'Trainer'}
        subtitle={trainer ? `${staffLevelLabel(trainer.starLevel)} trainer` : undefined}
        icon={<GraduationCap className="w-6 h-6 text-[var(--gold-400)]" />}
        breadcrumbs={crumbs}
      />

      <div className="mt-6 space-y-6" data-testid="trainer-page">
        {query.isLoading && <SectionLoading label="Loading trainer" minHeight="192px" />}

        {query.isError && (
          <ErrorState
            title="Failed to Load Trainer"
            message={userMessageFor(query.error).message}
            retry={{ label: 'Try Again', onClick: () => void query.refetch() }}
          />
        )}

        {!query.isLoading && !query.isError && !trainer && (
          <>
            <EmptyState
              variant="filtered"
              icon={<GraduationCap className="w-8 h-8" aria-hidden="true" />}
              title="Trainer Not Found"
              description="This trainer is no longer here. They may have been hired by someone else or retired."
            />
            {backTo && horseState === 'yours' && (
              <p className="trainer-gone__back">
                <BackToHorse horse={backTo} />
              </p>
            )}
          </>
        )}

        {trainer && personality && (
          <>
            <Surface variant="panel" className="space-y-5">
              <div className="flex flex-wrap items-center gap-3">
                <TrainerPersonalityBadge personality={trainer.personality} />
                <span className="text-sm text-[var(--text-secondary)]">
                  {personality.description}
                </span>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-sm">
                <div className="returning-staff__row">
                  <dt className="text-[var(--text-muted)]">Level</dt>
                  <dd className="text-[var(--text-primary)]" data-testid="trainer-level">
                    <StaffLevelStars level={trainer.starLevel} />
                  </dd>
                </div>
                <div className="returning-staff__row">
                  <dt className="text-[var(--text-muted)]">Specialty</dt>
                  <dd className="text-[var(--text-primary)]" data-testid="trainer-speciality">
                    {specialityKnown ? disciplineLabel(trainer.speciality ?? '') : 'Not shown'}
                  </dd>
                </div>
                <div className="returning-staff__row">
                  <dt className="text-[var(--text-muted)]">Training fee</dt>
                  <dd
                    className="text-[var(--text-primary)] inline-flex items-center gap-1"
                    data-testid="trainer-fee"
                  >
                    <Currency amount={trainer.sessionRate} /> per session
                  </dd>
                </div>
                {trainer.careerWeeks !== undefined && (
                  <div className="returning-staff__row">
                    <dt className="text-[var(--text-muted)]">Weeks on the job</dt>
                    <dd className="text-[var(--text-primary)]">{trainer.careerWeeks}</dd>
                  </div>
                )}
              </dl>
              <p className="text-xs text-[var(--text-muted)]" data-testid="trainer-fee-note">
                The fee is paid once each time this trainer trains one of your horses, once per
                horse each week.
              </p>

              {trainer.bio && (
                <p className="text-sm text-[var(--text-secondary)] italic">
                  &ldquo;{trainer.bio}&rdquo;
                </p>
              )}
            </Surface>

            <Surface variant="subtle" className="p-4" data-testid="trainer-fit">
              <p className="fantasy-caption text-[var(--text-secondary)] mb-1">
                Horse compatibility
              </p>
              <p className="text-xs text-[var(--text-muted)] italic">Coming soon</p>
            </Surface>

            {!trainer.retired && (
              <div>
                <Button type="button" onClick={openDialog} data-testid="assign-trainer-button">
                  Assign Trainer
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Closed with the trainer: one who has left leaves no empty dialog behind. */}
      <GameDialog open={dialogOpen && trainer !== null} onOpenChange={setDialogOpen}>
        {trainer && (
          <GameDialogContent size="sm" data-testid="assign-trainer-dialog">
            <GameDialogHeader>
              <GameDialogTitle>Assign Trainer</GameDialogTitle>
            </GameDialogHeader>
            <GameDialogBody>
              <p className="text-[var(--text-secondary)] text-sm mb-5 leading-relaxed">
                Assign <strong className="text-[var(--text-primary)]">{trainer.name}</strong>
                {viewedHorseName ? (
                  <>
                    {' '}
                    to <strong className="text-[var(--text-primary)]">{viewedHorseName}</strong>
                  </>
                ) : null}
                ?{marketplaceId ? ' They will join your training staff. Hiring is free.' : ''}
              </p>
              {viewedHorseId === undefined && (
                <div className="mb-4">
                  {horseNotYours && (
                    <p className="returning-staff__gone-horse">{horseNotYoursWords}</p>
                  )}
                  <label htmlFor="trainer-page-horse" className="type-label block mb-1.5">
                    Which horse?
                  </label>
                  <WholeNameSelect
                    id="trainer-page-horse"
                    value={pickedHorseId}
                    onChange={(e) => setPickedHorseId(e.target.value)}
                    options={[
                      { value: '', label: 'Choose a horse' },
                      ...(horses ?? [])
                        .filter((horse) => !isTooOldToTrain(horse.age))
                        .map((horse) => ({
                          value: String(horse.id),
                          label: noteFor(horse.id)?.isTheirs
                            ? `${horse.name} (already with this trainer)`
                            : horse.name,
                          disabled: noteFor(horse.id)?.isTheirs,
                        })),
                    ]}
                  />
                </div>
              )}
              <p ref={noteRef} role="status" tabIndex={-1} className="trainer-horse-choice__note">
                {checking ? 'Checking who trains this horse...' : chosenNote?.words}
              </p>
              <ListReloadNotice
                testId="trainer-check-error"
                message={
                  checkFailed
                    ? "We couldn't check who trains this horse now. If it has a trainer, they will be replaced."
                    : null
                }
                failure={assignments.errorUpdatedAt}
                onRetry={async () => !(await assignments.refetch()).isError}
                placeRef={noteRef}
              />
              {refusal && <InlineError message={refusal} className="mt-4" />}
            </GameDialogBody>
            <GameDialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setDialogOpen(false)}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={confirm}
                disabled={pending || checking || horseToAssign === null || chosenNote?.isTheirs}
                className="flex-1"
                data-testid="confirm-assign-button"
              >
                {pending ? 'Assigning...' : 'Assign Trainer'}
              </Button>
            </GameDialogFooter>
          </GameDialogContent>
        )}
      </GameDialog>
    </PageContainer>
  );
};

export default TrainerPage;
