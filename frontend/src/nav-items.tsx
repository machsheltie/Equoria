import { lazy } from 'react';
import {
  Home,
  HeartHandshake,
  Warehouse,
  User,
  Trophy,
  Globe,
  Settings,
  BarChart3,
  PersonStanding,
  ShoppingCart,
  Package,
} from 'lucide-react';
import { loadCompetitionBrowserPage, loadStablePage } from './lib/preloadPage';

// Lazy page imports — each page becomes a separate JS chunk loaded on demand
const StablePage = lazy(loadStablePage);
const TrainingPage = lazy(() => import('./pages/TrainingPage'));
const BreedingPage = lazy(() => import('./pages/BreedingPage'));
const StableRedirect = lazy(() => import('./pages/stable/StableRedirect'));
const ProfilePageNav = lazy(() => import('./pages/ProfilePage'));
const AvatarPage = lazy(() => import('./pages/AvatarPage'));
const CrestWorkshopPage = lazy(() => import('./pages/CrestWorkshopPage'));
const CompetitionBrowserPage = lazy(loadCompetitionBrowserPage);
const CompetitionResultsPage = lazy(() => import('./pages/CompetitionResultsPage'));
// Equoria-e0cn / Equoria-8g4n — conformation shows are now a tab inside
// CompetitionBrowserPage. ConformationShowsPage survives as a thin redirect
// (/conformation-shows → /competitions?tab=conformation) so the legacy URL
// keeps working.
const ConformationShowsPage = lazy(() => import('./pages/ConformationShowsPage'));
const PrizeHistoryPage = lazy(() => import('./pages/PrizeHistoryPage'));
const WorldHubPage = lazy(() => import('./pages/WorldHubPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const LeaderboardsPage = lazy(() => import('./pages/LeaderboardsPage'));
const RidersPage = lazy(() => import('./pages/RidersPage'));
const GroomsPage = lazy(() => import('./pages/GroomsPage'));
const VeterinarianPage = lazy(() => import('./pages/VeterinarianPage'));
const FarrierPage = lazy(() => import('./pages/FarrierPage'));
const FeedShopPage = lazy(() => import('./pages/FeedShopPage'));
const TackShopPage = lazy(() => import('./pages/TackShopPage'));
const BridlewayClothiersPage = lazy(() => import('./pages/BridlewayClothiersPage'));
const BreedingSpecialistPage = lazy(() => import('./pages/BreedingSpecialistPage'));
const PremiumShopPage = lazy(() => import('./pages/PremiumShopPage'));
// Epic 12 — Stable Management pages
const BankPage = lazy(() => import('./pages/BankPage'));
const InventoryPage = lazy(() => import('./pages/InventoryPage'));
// Equoria-rdg0d — Staff: the grooms, riders and trainers a player has hired
const StaffPage = lazy(() => import('./pages/StaffPage'));
const HallOfFamePage = lazy(() => import('./pages/HallOfFamePage'));
const SeasonalEventsPage = lazy(() => import('./pages/SeasonalEventsPage'));
// Epic 13 — Trainer System (World sub-location, route-only)
const TrainersPage = lazy(() => import('./pages/TrainersPage'));
const TrainerPage = lazy(() => import('./pages/TrainerPage'));
// Epic 21 — Marketplace Hub + sub-routes
const MarketplaceHubPage = lazy(() => import('./pages/MarketplaceHubPage'));
const HorseMarketplacePage = lazy(() => import('./pages/HorseMarketplacePage'));
const HorseTraderPage = lazy(() => import('./pages/HorseTraderPage'));
// Leathersmith Crafting Workshop
const CraftingPage = lazy(() => import('./pages/CraftingPage'));
// Epic 11 — Community pages
const CommunityPage = lazy(() => import('./pages/CommunityPage'));
const MessageBoardPage = lazy(() => import('./pages/MessageBoardPage'));
const MessageThreadPage = lazy(() => import('./pages/MessageThreadPage'));
const ClubsPage = lazy(() => import('./pages/ClubsPage'));
const MessagesPage = lazy(() => import('./pages/MessagesPage'));
const PlayerSearchPage = lazy(() => import('./pages/PlayerSearchPage'));
const PublicPlayerProfilePage = lazy(() => import('./pages/PublicPlayerProfilePage'));
// Equoria-wbt8l — News (the Night Road) and the staff News Desk
const NewsPage = lazy(() => import('./pages/NewsPage'));
const NeedHelpPage = lazy(() => import('./pages/NeedHelpPage'));
const NewsDeskPage = lazy(() => import('./pages/NewsDeskPage'));
// Equoria-kd2dd — the in-game new player guide (route-only: its navigation link is undecided)
const GuidePage = lazy(() => import('./pages/GuidePage'));

/**
 * Navigation items for the Equoria application
 * Defines the main navigation structure with routes, icons, and page components.
 * World sub-location routes (/vet, /farrier, /grooms, etc.) are registered here
 * for App.tsx route mapping but do not appear in the main navigation bar.
 *
 * Pages are lazy-loaded — each route is a separate JS chunk loaded on demand.
 */
export const navItems = [
  {
    title: 'Home',
    to: '/',
    icon: <Home className="h-4 w-4" />,
    Page: StablePage,
  },
  {
    // The stable is the page at `/` (Q-DESK-1108 A); its old address passes on to it.
    title: 'Stable',
    to: '/stable',
    icon: <Warehouse className="h-4 w-4" />,
    Page: StableRedirect,
  },
  {
    title: 'Inventory',
    to: '/inventory',
    icon: <Package className="h-4 w-4" />,
    Page: InventoryPage,
  },
  {
    title: 'Staff',
    to: '/staff',
    icon: null,
    Page: StaffPage,
  },
  {
    // Route only: the Breeding Hall was removed (owner ruling q89); old links
    // land in the stable.
    title: 'Breeding',
    to: '/breeding',
    icon: <HeartHandshake className="h-4 w-4" />,
    Page: BreedingPage,
  },
  {
    title: 'Competitions',
    to: '/competitions',
    icon: <Trophy className="h-4 w-4" />,
    Page: CompetitionBrowserPage,
  },
  {
    title: 'World',
    to: '/world',
    icon: <Globe className="h-4 w-4" />,
    Page: WorldHubPage,
  },
  {
    title: 'Marketplace',
    to: '/marketplace',
    icon: <ShoppingCart className="h-4 w-4" />,
    Page: MarketplaceHubPage,
  },
  {
    title: 'Riders',
    to: '/riders',
    icon: <PersonStanding className="h-4 w-4" />,
    Page: RidersPage,
  },
  {
    title: 'Leaderboards',
    to: '/leaderboards',
    icon: <BarChart3 className="h-4 w-4" />,
    Page: LeaderboardsPage,
  },
  {
    title: 'Settings',
    to: '/settings',
    icon: <Settings className="h-4 w-4" />,
    Page: SettingsPage,
  },
  {
    title: 'Profile',
    to: '/profile',
    icon: <User className="h-4 w-4" />,
    Page: ProfilePageNav,
  },
  // The dressing room (Equoria-e31ko.1): reached from the Profile page once it is open.
  {
    title: 'Avatar',
    to: '/avatar',
    icon: null,
    Page: AvatarPage,
  },
  // The crest workshop (Equoria-e31ko.2): reached from the Profile page once it is open.
  {
    title: 'Crest workshop',
    to: '/profile/crest',
    icon: null,
    Page: CrestWorkshopPage,
  },
  // World sub-locations — routes only, not shown in main nav bar
  {
    title: 'Grooms',
    to: '/grooms',
    icon: null,
    Page: GroomsPage,
  },
  {
    title: 'Vet Clinic',
    to: '/vet',
    icon: null,
    Page: VeterinarianPage,
  },
  {
    title: 'Farrier',
    to: '/farrier',
    icon: null,
    Page: FarrierPage,
  },
  {
    title: 'Feed Shop',
    to: '/feed-shop',
    icon: null,
    Page: FeedShopPage,
  },
  {
    title: 'Tack Shop',
    to: '/tack-shop',
    icon: null,
    Page: TackShopPage,
  },
  {
    title: 'Bridleway Clothiers',
    to: '/bridleway-clothiers',
    icon: null,
    Page: BridlewayClothiersPage,
  },
  {
    title: 'Breeding Specialist',
    to: '/breeding-specialist',
    icon: null,
    Page: BreedingSpecialistPage,
  },
  {
    title: 'Premium Shop',
    to: '/premium-shop',
    icon: null,
    Page: PremiumShopPage,
  },
  {
    title: 'Leathersmith Workshop',
    to: '/crafting',
    icon: null,
    Page: CraftingPage,
  },
  // Epic 12 — Stable management pages (routes only, linked from dashboard/nav)
  {
    title: 'Bank',
    to: '/bank',
    icon: null,
    Page: BankPage,
  },
  // Training kept as a route-only registration after feed-system redesign
  // moved Training off the main nav (A13). The page still works for direct
  // navigation but is no longer a sidebar entry.
  {
    title: 'Training',
    to: '/training',
    icon: null,
    Page: TrainingPage,
  },
  {
    // Equoria-vb1n0 (owner rulings 2026-10-28): the Hall of Fame. The former
    // Stable Profile view is gone (the player's page is the stable's page,
    // /profile); old /my-stable links redirect here (App.tsx).
    title: 'Hall of Fame',
    to: '/hall-of-fame',
    icon: null,
    Page: HallOfFamePage,
  },
  {
    // Equoria-m1wpx (owner ruling Q-DESK-589): the month's theme and this week's tasks,
    // under COMPETE.
    title: 'Seasonal Events',
    to: '/seasonal-events',
    icon: null,
    Page: SeasonalEventsPage,
  },
  // Epic 13 — Trainer System (World sub-location, accessible via World Hub card)
  {
    title: 'Trainers',
    to: '/trainers',
    icon: null,
    Page: TrainersPage,
  },
  // Equoria-r8a6h (q82): one page per trainer, hired or on offer.
  {
    title: 'Trainer',
    to: '/trainers/:trainerId',
    icon: null,
    Page: TrainerPage,
  },
  {
    title: 'Trainer on offer',
    to: '/trainers/offers/:marketplaceId',
    icon: null,
    Page: TrainerPage,
  },
  // Epic 21 — Marketplace sub-routes (hub at /marketplace; sub-pages linked from hub cards)
  {
    title: 'Horse Marketplace',
    to: '/marketplace/horses',
    icon: null,
    Page: HorseMarketplacePage,
  },
  {
    title: 'Horse Trader',
    to: '/marketplace/horse-trader',
    icon: null,
    Page: HorseTraderPage,
  },
  // Epic 5 — Competition results and prize history (route-only; linked from competition browser / results modal)
  {
    title: 'Competition Results',
    to: '/competition-results',
    icon: null,
    Page: CompetitionResultsPage,
  },
  // Equoria-iz7eu: one show's results, opened straight from its address
  // (While You Were Away, shared links). The page reads :competitionId.
  {
    title: 'Show Results',
    to: '/competition-results/:competitionId',
    icon: null,
    Page: CompetitionResultsPage,
  },
  // Equoria-e0cn — Conformation shows entry surface (route-only)
  {
    title: 'Conformation Shows',
    to: '/conformation-shows',
    icon: null,
    Page: ConformationShowsPage,
  },
  {
    title: 'Prize History',
    to: '/prizes',
    icon: null,
    Page: PrizeHistoryPage,
  },
  // Epic 11 — Community pages (Community linked from main nav; sub-pages route-only)
  {
    title: 'Community',
    to: '/community',
    icon: null,
    Page: CommunityPage,
  },
  {
    title: 'Message Board',
    to: '/message-board',
    icon: null,
    Page: MessageBoardPage,
  },
  {
    title: 'Thread',
    to: '/message-board/:threadId',
    icon: null,
    Page: MessageThreadPage,
  },
  {
    title: 'Clubs',
    to: '/clubs',
    icon: null,
    Page: ClubsPage,
  },
  {
    title: 'Messages',
    to: '/messages',
    icon: null,
    Page: MessagesPage,
  },
  // Equoria-h3b6u (BF-02): Player Search in Community nav + public player profile route.
  {
    title: 'Player Search',
    to: '/players',
    icon: null,
    Page: PlayerSearchPage,
  },
  {
    title: 'Player Profile',
    to: '/players/:username',
    icon: null,
    Page: PublicPlayerProfilePage,
  },
  // Equoria-vc5x1 — Need Help?: reached from the "!" button in the top bar.
  {
    title: 'Need Help?',
    to: '/help',
    icon: null,
    Page: NeedHelpPage,
  },
  // Equoria-wbt8l — News: linked from the main navigation (navItems.ts) and
  // from While You Were Away's "Okay". The desk is staff-only (route-only).
  {
    title: 'News',
    to: '/news',
    icon: null,
    Page: NewsPage,
  },
  {
    title: 'News Desk',
    to: '/news/desk',
    icon: null,
    Page: NewsDeskPage,
  },
  // Equoria-kd2dd — the new player guide. Route-only on purpose: the owner has not
  // yet decided where its link lives, so it is opened from the one-time welcome note.
  {
    title: 'Guide',
    to: '/guide',
    icon: null,
    Page: GuidePage,
  },
];

/**
 * Type definition for navigation items
 */
export type NavItem = {
  title: string;
  to: string;
  icon: React.ReactNode;
  Page: React.LazyExoticComponent<React.ComponentType>;
};
