/**
 * TrainersPage — World > Trainers Location (Epic 13)
 *
 * The Trainers location in the World hub. Two modes:
 * - Manage: View current trainers, assignments, career progress
 * - Hire: Browse and hire trainer candidates from marketplace
 *
 * Follows the "Hire → Assign → Discover → Retire" staff system pattern.
 * Mirrors RidersPage.tsx (Epic 9C) and GroomsPage.tsx (Epic 7).
 *
 * Design-system migration (Equoria-o5hub, world-services family): management
 * page → PageHeader (not PageHero — no location artwork), PageContainer wide,
 * Surface for the info panel. Tabs were already CanonicalTabs.
 */

import React, { useState } from 'react';
import { Link } from 'react-router';
import { GraduationCap, ShoppingBag } from 'lucide-react';
import TrainerList from '@/components/trainer/TrainerList';
import MyTrainersDashboard from '@/components/trainer/MyTrainersDashboard';
import { useAuth } from '@/contexts/AuthContext';
import { useCameFromHorse } from '@/hooks/useCameFromHorse';
import { useTrainerAssignments, useUserTrainers } from '@/hooks/api/useTrainers';
import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Surface } from '@/components/ui/Surface';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/game';
import '@/styles/trainerHorses.css';

type TrainersTab = 'manage' | 'hire';

const TrainersPage: React.FC = () => {
  // Opened from a horse's page (?horseId=), the listing assigns to that horse.
  const { horseId, state: horseState } = useCameFromHorse();
  const [activeTab, setActiveTab] = useState<TrainersTab>(horseId ? 'hire' : 'manage');
  const { user } = useAuth();
  // Come from a horse, a player's own trainer can take it too (Equoria-sriba).
  const { data: ownTrainers } = useUserTrainers(horseId ? (user?.id ?? '') : '');
  const { data: assignments } = useTrainerAssignments();
  const canUseOwnTrainer = Array.isArray(ownTrainers) && ownTrainers.length > 0;

  return (
    <PageContainer variant="wide" padded={false} className="pb-8">
      <PageHeader
        title="Trainer Academy"
        subtitle="Hire and manage trainers to coach your horses"
        icon={<GraduationCap className="w-6 h-6 text-[var(--gold-400)]" />}
        breadcrumbs={
          <nav aria-label="Breadcrumb" className="flex items-center gap-2">
            <Link to="/world" className="hover:text-[var(--text-primary)] transition-colors">
              World
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-[var(--text-primary)]">Trainers</span>
          </nav>
        }
      />

      <div className="mt-6">
        {/* Manage / Hire Tabs — CanonicalTabs underline variant (Equoria-o5hub.11) */}
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TrainersTab)}>
          <TabsList aria-label="Trainers section">
            <TabsTrigger value="manage" data-testid="manage-tab">
              <GraduationCap className="w-4 h-4 inline-block mr-2" aria-hidden="true" />
              Manage Trainers
            </TabsTrigger>
            <TabsTrigger value="hire" data-testid="hire-tab">
              <ShoppingBag className="w-4 h-4 inline-block mr-2" aria-hidden="true" />
              Hire Trainers
            </TabsTrigger>
          </TabsList>
          <TabsContent value="manage">
            <MyTrainersDashboard
              userId={user?.id ?? ''}
              viewedHorseId={horseId}
              onBrowseMarketplace={() => setActiveTab('hire')}
            />
          </TabsContent>
          <TabsContent value="hire">
            {canUseOwnTrainer && (
              <Surface
                variant="panel"
                className="own-trainers-note"
                data-testid="own-trainers-note"
              >
                <p className="own-trainers-note__words">
                  You don&apos;t have to hire again. A trainer can train any number of your horses.
                </p>
                <Button type="button" variant="secondary" onClick={() => setActiveTab('manage')}>
                  Choose one of my trainers
                </Button>
              </Surface>
            )}
            <TrainerList
              userId={user?.id ?? ''}
              horseId={horseId}
              horseNotYours={horseState === 'notYours'}
              assignments={assignments}
            />
          </TabsContent>
        </Tabs>
      </div>

      {/* Info Panel */}
      <Surface variant="panel" as="aside" className="mt-10 text-sm text-[var(--text-muted)]">
        <h3 className="font-semibold text-[var(--text-primary)] mb-2">About Trainers</h3>
        <ul className="space-y-1 list-disc list-inside">
          <li>A horse needs an assigned trainer before it can train</li>
          <li>
            Every session adds at least +5 to the training score in the discipline you train. Now
            and then, a trainer with two or more stars draws out one point more
          </li>
          <li>A trainer can train any number of your horses. Each horse has one trainer</li>
          <li>Each trainer has hidden specialties</li>
          <li>Only an Expert trainer&apos;s specialization is shown</li>
          <li>
            Trainers keep the star level they came with. Their level sets the fee you pay each time
            you train with them
          </li>
          <li>Mandatory retirement at 80 weeks — plan your succession</li>
        </ul>
      </Surface>
    </PageContainer>
  );
};

export default TrainersPage;
