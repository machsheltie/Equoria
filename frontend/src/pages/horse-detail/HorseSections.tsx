/**
 * HorseSections: the four signs and the open section under them (Equoria-mz0at.15;
 * Q-DESK-983 A). The open tab is in the page link (useHorseTab); the closed ones
 * are not on the page at all.
 */
import React, { lazy, Suspense } from 'react';
import ConformationTab from '@/components/horse/ConformationTab';
import GaitsTab from '@/components/horse/GaitsTab';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { useHorseTab } from '@/hooks/useHorseTab';
import '@/styles/horsePage.css';
import DisciplinesTab from './DisciplinesTab';
import { HorseChapters, isOwnerOnlyTab } from './HorseChapters';
import type { Horse } from './HorseDetailPageTypes';
import HorseOffspringList from './HorseOffspringList';
import OverviewTab from './OverviewTab';
import PedigreeTab from './PedigreeTab';
import { isTooOldToTrain } from '@/lib/horseAgePolicy';
import PrestigeSection from './PrestigeSection';
import ProgressionTab from './ProgressionTab';
import ShowResultsTab from './ShowResultsTab';
import type { TabType } from './statHelpers';
import TackTab from './TackTab';

// The two heavy ones, read when first opened.
const GeneticsTab = lazy(() => import('./GeneticsTab'));
const TrainingTab = lazy(() => import('./TrainingTab'));

interface HorseSectionsProps {
  horse: Horse;
  visitor: boolean;
  onOpenTemperaments: () => void;
  onAssignRider: () => void;
  /** Stud / Sale: the page holds its listing and the sale window. */
  studSale: React.ReactNode;
}

function Section({ tab, children }: { tab: TabType; children: React.ReactNode }) {
  return (
    <TabsContent value={tab} className="horse-page-panel">
      {children}
    </TabsContent>
  );
}

function Later({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <p className="horse-page-loading" role="status">
          Opening {name}…
        </p>
      }
    >
      {children}
    </Suspense>
  );
}

export function HorseSections({
  horse,
  visitor,
  onOpenTemperaments,
  onAssignRider,
  studSale,
}: HorseSectionsProps) {
  const [tab, setTab] = useHorseTab();
  // An owner's link opened by a visitor: a tab that is not there cannot be open,
  // or no tab at all could be reached with the keyboard.
  const openTab = visitor && isOwnerOnlyTab(tab) ? 'overview' : tab;

  return (
    // Put up afresh when a visited horse becomes the player's own: the arrow keys follow
    // the order in which the tabs were hung. A new key on the signs alone is not enough,
    // as Tabs would forget the ones both have.
    <Tabs
      key={visitor ? 'visitor' : 'owner'}
      value={openTab}
      onValueChange={(next) => setTab(next as TabType)}
    >
      <HorseChapters visitor={visitor} />
      <Section tab="overview">
        <OverviewTab
          horse={horse}
          onOpenTemperamentReference={onOpenTemperaments}
          onAssignRider={visitor ? undefined : onAssignRider}
        />
      </Section>
      <Section tab="disciplines">
        <DisciplinesTab horse={horse} />
      </Section>
      <Section tab="genetics">
        <Later name="Genetics">
          <GeneticsTab horse={horse} />
        </Later>
      </Section>
      <Section tab="conformation">
        {/* The breed, to compare its scores with the breed's average. */}
        <ConformationTab horseId={horse.id} breedId={horse.breedId} />
      </Section>
      <Section tab="gaits">
        <GaitsTab horseId={horse.id} />
      </Section>
      <Section tab="progression">
        <ProgressionTab horse={horse} />
      </Section>
      <Section tab="training">
        <Later name="Training">
          <TrainingTab horse={horse} />
        </Later>
      </Section>
      <Section tab="show-results">
        {/* Visitors see the Prestige too (Q-DESK-918 B). */}
        <PrestigeSection horseId={horse.id} retired={isTooOldToTrain(horse.ageYears)} />
        <ShowResultsTab horseId={horse.id} />
      </Section>
      <Section tab="pedigree">
        <PedigreeTab horse={horse} />
      </Section>
      <Section tab="progeny">
        <HorseOffspringList horse={horse} />
      </Section>
      <Section tab="tack">
        <TackTab horse={horse} />
      </Section>
      <Section tab="stud-sale">{studSale}</Section>
    </Tabs>
  );
}
