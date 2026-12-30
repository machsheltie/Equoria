/**
 * GroomsPage — World > Grooms Location (Epic 10)
 *
 * The Grooms location in the World hub. Two modes:
 * - Manage: View hired grooms, assignments, bond scores, salary
 * - Hire: Browse the groom marketplace
 *
 * Wraps existing MyGroomsDashboard + GroomList components from Epic 7.
 * Mirrors RidersPage.tsx pattern.
 *
 * Design-system migration (Equoria-o5hub, world-services family): management
 * page → PageHeader (not PageHero — no location artwork), PageContainer wide,
 * Surface for the info panel. Tabs were already CanonicalTabs.
 */

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Users, ShoppingBag, Leaf } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import GroomList from '@/components/groom/GroomList';
import MyGroomsDashboard from '@/components/groom/MyGroomsDashboard';
import AssignGroomModal from '@/components/groom/AssignGroomModal';
import StaffAssignedNews from '@/components/common/StaffAssignedNews';
import { useGroomAssignments, useUserGrooms } from '@/hooks/api/useGrooms';
import { useCameFromHorse } from '@/hooks/useCameFromHorse';
import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Surface } from '@/components/ui/Surface';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/game';
import '@/styles/myGrooms.css';

type GroomsTab = 'manage' | 'hire';

const GroomsPage: React.FC = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<GroomsTab>('manage');

  const userId = user?.id ?? ''; // j2a51 diagnostic: raw UUID to reproduce the live crash

  // Equoria-e861f: "Assign Groom" on a horse's page (and its Care area's "Assign a
  // groom") arrive with ?horseId=. The horse it came from is the one the groom is
  // assigned to, so the assign dialog opens for that horse. With no grooms hired, the
  // Manage tab invites her to hire, and the dialog opens after her first hire.
  const { horseId, horse, backTo } = useCameFromHorse();
  const horseName = horse?.name || 'your horse';
  const { data: grooms = [], isFetching: readingGrooms } = useUserGrooms(userId);
  const assignments = useGroomAssignments();
  const hasGroom = assignments.data?.some((a) => a.isActive && a.foalId === horseId) ?? false;
  // Decided once, when both lists have answered: coming Back to this page after the horse
  // has a groom must not ask again (Equoria-hxt2t). A failed read does not stand in the way.
  const [assignWindow, setAssignWindow] = useState<'undecided' | 'open' | 'closed'>('undecided');
  const canDecide =
    horse !== undefined && grooms.length > 0 && !readingGrooms && !assignments.isFetching;
  useEffect(() => {
    if (canDecide && assignWindow === 'undecided') setAssignWindow(hasGroom ? 'closed' : 'open');
  }, [canDecide, assignWindow, hasGroom]);

  // The groom just given that horse, until a list read after it says otherwise: a read that
  // failed says nothing.
  const [assigned, setAssigned] = useState<{
    groomId: number;
    groomName: string;
    at: number;
  } | null>(null);
  const stillAssigned =
    assigned !== null &&
    (!assignments.data ||
      assignments.dataUpdatedAt <= assigned.at ||
      assignments.data.some(
        (a) => a.isActive && a.foalId === horseId && a.groomId === assigned.groomId
      ));

  return (
    <PageContainer variant="wide" padded={false} className="pb-8">
      <PageHeader
        title="Groom Quarters"
        subtitle="Hire and manage grooms for daily horse care"
        icon={<Leaf className="w-6 h-6 text-[var(--gold-400)]" />}
        breadcrumbs={
          <nav aria-label="Breadcrumb" className="flex items-center gap-2">
            <Link to="/world" className="hover:text-[var(--text-primary)] transition-colors">
              World
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-[var(--text-primary)]">Grooms</span>
          </nav>
        }
      />

      <div className="grooms-page mt-6">
        {/* Manage / Hire Tabs — CanonicalTabs underline variant (Equoria-o5hub.11) */}
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as GroomsTab)}>
          <TabsList className="grooms-tabs" aria-label="Grooms section">
            <TabsTrigger value="manage" data-testid="manage-tab">
              <Users className="w-4 h-4 inline-block mr-2" aria-hidden="true" />
              Manage Grooms
            </TabsTrigger>
            <TabsTrigger
              value="hire"
              data-testid="hire-tab"
              data-onboarding-target="groom-hire-button"
            >
              <ShoppingBag className="w-4 h-4 inline-block mr-2" aria-hidden="true" />
              Hire Grooms
            </TabsTrigger>
          </TabsList>
          <TabsContent value="manage">
            <StaffAssignedNews
              words={stillAssigned ? `${assigned.groomName} now looks after ${horseName}.` : null}
              backTo={backTo}
              className="staff-news--strip"
            />
            <MyGroomsDashboard userId={userId} onBrowseMarketplace={() => setActiveTab('hire')} />
          </TabsContent>
          <TabsContent value="hire">
            {/* Grooms other stables let go are in this same list (q153, q177, q284). */}
            <GroomList
              backTo={backTo}
              lookingAfter={stillAssigned ? { groomId: assigned.groomId, horseName } : null}
            />
          </TabsContent>
        </Tabs>
      </div>

      {horse && assignWindow === 'open' && (
        <AssignGroomModal
          isOpen
          onClose={() => setAssignWindow('closed')}
          horseId={Number(horse.id)}
          horseName={String(horse.name ?? '')}
          onAssignmentComplete={(groom) => setAssigned({ ...groom, at: Date.now() })}
          availableGrooms={grooms}
        />
      )}

      {/* Info Panel */}
      <Surface variant="panel" as="aside" className="mt-10 text-sm text-[var(--text-muted)]">
        <h3 className="font-semibold text-[var(--text-primary)] mb-2">About Grooms</h3>
        <ul className="space-y-1 list-disc list-inside">
          <li>
            A groom never works on their own: each day, press Groom Horse for each horse in their
            care and choose the activity
          </li>
          <li>Foals benefit most from consistent groom care during development</li>
          <li>
            Every groom starts as a Rookie and climbs a star level as they complete shows. A Rookie
            shows you only their personality, and each new level reveals more of their hidden likes
            and dislikes
          </li>
          <li>
            Each groom costs one weekly fee at their star level, however many horses they look after
          </li>
        </ul>
      </Surface>
    </PageContainer>
  );
};

export default GroomsPage;
