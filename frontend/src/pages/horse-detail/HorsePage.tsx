/**
 * HorsePage: one horse (Equoria-mz0at.15; Q-DESK-922, horsepage.jpg). The horse in
 * its stall with its name, rosettes and buttons, the slate strip of its records, and
 * its twelve sections under four carved signs. Another player's horse opens the same
 * page to read, without the owner's buttons and tabs (q205).
 *
 * No route leads here yet; Equoria-mz0at.5 makes it the page at /horses/:id.
 */
import React from 'react';
import { useLocation, useNavigate, useNavigationType, useParams } from 'react-router';
import FoalBirthCard from '@/components/horse/FoalBirthCard';
import NominateHallOfFameButton from '@/components/horse/NominateHallOfFameButton';
import TemperamentReferenceModal from '@/components/horse/TemperamentReferenceModal';
import { useAuth } from '@/contexts/AuthContext';
import { useDelistHorse } from '@/hooks/api/useMarketplace';
import { useUserRiders } from '@/hooks/api/useRiders';
import { isTooOldToTrain } from '@/lib/horseAgePolicy';
import { horseAgeDays, youngHorseDays } from '@/lib/horseAgeWords';
import { isUnnamed } from '@/lib/horseNamePolicy';
import { actionMessageFor, delistHorseRefused } from '@/lib/http/actionMessage';
import { rosterPlaceGeneration } from '@/lib/rosterPlace';
import '@/styles/horsePage.css';
import type { Horse } from './HorseDetailPageTypes';
import { HorseSections } from './HorseSections';
import { HorseVisitContext } from './horseVisitContext';
import ListForSaleModal from './ListForSaleModal';
import RiderPickerModal from './RiderPickerModal';
import StallActions from './StallActions';
import StallFront, { EmptyStall } from './StallFront';
import StudSaleTab from './StudSaleTab';
import { useHorsePage, type HorsePageRead } from './useHorsePage';

/**
 * A new visit starts at the top: a parent opened from low on the page would else
 * open low down. Back is the browser's to place, and #care is the Groom button's.
 */
function useStartAtTop() {
  const isBack = useNavigationType() === 'POP';
  const { hash } = useLocation();
  React.useLayoutEffect(() => {
    if (!isBack && hash !== '#care') window.scrollTo(0, 0);
    // Once a visit, whatever changes after: a tab changes the address too.
  }, []);
}

/** The board's words when there is no horse; the way back is the stall's own link. */
function NoHorse({
  title,
  words,
  onRetry,
}: {
  title: string;
  words: string;
  onRetry?: () => void;
}) {
  const heading = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => {
    // Not when the player already has the focus somewhere.
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div role="alert">
      <h1 ref={heading} tabIndex={-1} className="stall-board__title">
        {title}
      </h1>
      <p className="horse-page-text">{words}</p>
      {onRetry && (
        <button
          type="button"
          className="horse-page-button horse-page-button--primary"
          onClick={onRetry}
        >
          Retry
        </button>
      )}
    </div>
  );
}

/** What the empty stall says. `onRetry` first finds the focus another place. */
function BoardWords({
  read,
  onRetry,
}: {
  read: Exclude<HorsePageRead, { state: 'open' }>;
  onRetry: (retry: () => void) => void;
}) {
  if (read.state === 'loading') {
    return (
      <div role="status" aria-label="Loading horse details">
        <p className="horse-page-loading">Opening the stall…</p>
      </div>
    );
  }
  if (read.state === 'notFound') {
    return (
      <NoHorse
        title="Horse Not Found"
        words="The horse you are looking for does not exist or has been removed."
      />
    );
  }
  return (
    <NoHorse
      title="Error Loading Horse"
      words="An error occurred while loading the horse details. Please try again."
      onRetry={() => onRetry(read.retry)}
    />
  );
}

/** The page's own row of the strip; null when it would certainly be empty. */
function stripExtras(horse: Horse, visitor: boolean, openSire: (id: number) => void) {
  const sireId = horse.parentIds?.sireId;
  const mayBeNominated = !visitor && isTooOldToTrain(horse.ageYears);
  if (!sireId && !mayBeNominated) return null;
  return (
    <>
      {sireId && (
        <button type="button" className="horse-page-button" onClick={() => openSire(sireId)}>
          View Parents
        </button>
      )}
      {mayBeNominated && (
        <NominateHallOfFameButton
          horseId={horse.id}
          horseName={horse.name}
          ageYears={horse.ageYears}
        />
      )}
    </>
  );
}

function OpenHorse({ read }: { read: Extract<HorsePageRead, { state: 'open' }> }) {
  const { horse, visit, sireName, refetch } = read;
  const visitor = visit !== null;
  const navigate = useNavigate();
  const { user } = useAuth();
  const riders = useUserRiders(user?.id ?? 0);
  const delist = useDelistHorse();
  const [isEditing, setIsEditing] = React.useState(false);
  const [editName, setEditName] = React.useState('');
  const [openWindow, setOpenWindow] = React.useState<'temperaments' | 'riders' | 'sale' | null>(
    null
  );
  const closeWindow = () => setOpenWindow(null);
  const openRiders = () => setOpenWindow('riders');
  const openSale = () => setOpenWindow('sale');

  return (
    <HorseVisitContext.Provider value={visit}>
      <StallFront
        horse={horse}
        sireName={sireName}
        isEditing={isEditing}
        editName={editName}
        onStartEdit={() => {
          // An unnamed horse opens an empty field (Equoria-4fnro).
          setEditName(isUnnamed(horse.name) ? '' : horse.name);
          setIsEditing(true);
        }}
        onCancelEdit={() => setIsEditing(false)}
        onChangeEditName={setEditName}
        refetch={refetch}
        actions={
          visitor ? null : (
            <StallActions
              horse={horse}
              onAssignRider={openRiders}
              onListForSale={openSale}
              refetch={refetch}
            />
          )
        }
        stripExtras={stripExtras(horse, visitor, (id) => navigate(`/horses/${id}`))}
      />
      <HorseSections
        horse={horse}
        visitor={visitor}
        onOpenTemperaments={() => setOpenWindow('temperaments')}
        onAssignRider={openRiders}
        studSale={
          <StudSaleTab
            horse={horse}
            onListForSale={openSale}
            onDelist={() => delist.mutate(horse.id, { onSuccess: refetch })}
            isDelisting={delist.isPending}
            delistError={
              delist.isError ? actionMessageFor(delist.error, delistHorseRefused) : undefined
            }
          />
        }
      />

      {/* The first time the player opens a new foal (Q-DESK-858 A). */}
      <FoalBirthCard
        horseId={horse.id}
        breed={horse.breed}
        eligible={!visitor && (horseAgeDays(horse.dateOfBirth) ?? Infinity) < youngHorseDays}
      />
      <TemperamentReferenceModal
        isOpen={openWindow === 'temperaments'}
        onClose={closeWindow}
        highlightTemperament={horse.temperament ?? null}
      />
      {!visitor && (
        <>
          <RiderPickerModal
            isOpen={openWindow === 'riders'}
            onClose={closeWindow}
            horseId={horse.id}
            horseName={horse.name}
            riders={riders.data}
            isLoading={riders.isLoading}
            onRetry={() => void riders.refetch()}
          />
          <ListForSaleModal
            isOpen={openWindow === 'sale'}
            onClose={closeWindow}
            horseId={horse.id}
            horseName={horse.name}
            onSuccess={refetch}
          />
        </>
      )}
    </HorseVisitContext.Provider>
  );
}

function HorseVisitPage({ id }: { id: number }) {
  const read = useHorsePage(id);
  const page = React.useRef<HTMLDivElement>(null);
  const board = React.useRef<HTMLDivElement>(null);
  const hasRetried = React.useRef(false);
  useStartAtTop();

  const isOpen = read.state === 'open';
  React.useEffect(() => {
    // The board that held the focus after Retry has gone: the page takes it.
    if (!isOpen || !hasRetried.current) return;
    hasRetried.current = false;
    if (document.activeElement === document.body) page.current?.focus({ preventScroll: true });
  }, [isOpen]);

  const onRetry = (retry: () => void) => {
    // The pressed button leaves with its message.
    hasRetried.current = true;
    board.current?.focus({ preventScroll: true });
    retry();
  };

  return (
    <div ref={page} tabIndex={-1} className="horse-page">
      {isOpen ? (
        <OpenHorse read={read} />
      ) : (
        <EmptyStall
          board={
            <div ref={board} tabIndex={-1} className="stall-board__words">
              <BoardWords read={read} onRetry={onRetry} />
            </div>
          }
        />
      )}
    </div>
  );
}

/**
 * Another horse, or another player signing in on this browser tab, starts the page
 * afresh: no half-typed name, open window or refusal may pass to them.
 */
export default function HorsePage() {
  const { id } = useParams<{ id: string }>();
  // For the new render when the player changes; the generation has turned by then.
  useAuth();
  return <HorseVisitPage key={`${rosterPlaceGeneration()} ${id}`} id={Number(id)} />;
}
