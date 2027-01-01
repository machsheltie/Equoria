/**
 * economy module public API (named-export service contract).
 *
 * Equoria-q4uem.4 (WS4 S4): this barrel lists exactly the names other modules, the
 * application layer (backend/app) and repository scripts import. Route modules are
 * wired only by backend/app/routers.mjs and are not exported here; HTTP controllers
 * are not domain capabilities and are not exported for production use. Cross-module
 * imports still go through this file (ESLint, CONTRIBUTING.md "Module public API
 * boundaries"); add a name here when a consumer genuinely needs it, never `export *`.
 */

export { feedCatalog, feedCatalogItems } from './feedShop/services/feedCatalog.mjs';
// Equoria-dcpyc.10: the training sheet says whether the horse is shod.
export { isShodThisWeek } from './farrier/services/shoeingWeek.mjs';
// Equoria-t4ekc.1: the herbs a Herbalist makes, and whether a player holds a job now.
export { herbCatalog, herbCategory } from './feedShop/services/herbCatalog.mjs';
// Equoria-t4ekc.3: giving one to a horse (Horses has the horse, Economy the rules).
export {
  feedingHerbById,
  heldHerbIndex,
  heldHerbs,
  herbFeedingEffects,
  herbGivenToday,
  herbRefusal,
  rosehipTreat,
  rosehipTreatBond,
  withHerbGiven,
} from './feedShop/services/herbGiving.mjs';
export { lockInventoryTx, writeInventoryTx } from './shopShelf/services/shelfInventory.mjs';
export { withoutStoredCareRecords } from './services/storedCareRecords.mjs';
export { holdsJob, jobHoldersWhere } from './membership/services/playerJobs.mjs';
export {
  InsufficientFundsError,
  systemAccountBurn,
  systemAccountShowEscrow,
  creditSystemAccount,
  debitMoneyOrThrow,
  debitSystemAccountOrThrow,
  getTransactionsForUser,
  lockSystemAccountTx,
  recordTransaction,
  recordTransactionTx,
} from './services/financialLedgerService.mjs';
// Equoria-6ylxn.1: a button charges only the price it shows.
export { assertShownPrice, PriceChangedError, sendPriceChanged } from './services/shownPrice.mjs';
// Equoria-li9s4.5: paying with Premium Tokens (Horses sells a horse's new shade).
export {
  PremiumTokenRefusedError,
  spendPremiumTokensTx,
} from './services/premiumTokenLedgerService.mjs';
// Equoria-ozsly: what each Premium level gives, and whether a player is Premium now.
export { premiumLevels } from './membership/premiumLevels.mjs';
export { readPremiumStatus } from './membership/services/premiumStatus.mjs';
// Equoria-hoawb.2: members' monthly tokens, paid by the nightly job (services/jobs/membershipTokensJob.mjs).
export { payMembershipTokens } from './membership/services/membershipTokens.mjs';
// Equoria-7apqc: recognizing a purchase that is sent twice.
export {
  findEarlierPurchase,
  findRepeatUnderLock,
  optionalKeyRefusal,
  purchaseMarkOf,
  requestKeyRefusal,
  sentRequestKey,
} from './services/purchaseRepeat.mjs';
export {
  TransferPayeeNotFoundError,
  transferUserMoneyOrThrow,
} from './services/userMoneyTransfer.mjs';
export {
  tackInventory,
  allTackItems,
  tackCatalogItems,
  tackEffectFields,
} from './tackShop/services/tackInventory.mjs';
export {
  allPurposeTackPoints,
  conformationTackBonusLabel,
  conformationTackDiscipline,
  disciplineTackPoints,
  drivingDisciplines,
  tackBonusLabel,
  tackCategoryLabel,
  withCategoryLabel,
} from './tackShop/services/tackBonusLabels.mjs';
export { tackCountsIn, tackItemPoints } from './tackShop/services/tackWearRules.mjs';
// Equoria-uhk47 (design B-9): the four Parade item places and Glitter Spray's week.
export {
  decorationPlaceRefusal,
  glitterSprayActiveOn,
  glitterSprayDayIndex,
  glitterSprayItemId,
  glitterSprayRefusal,
  glitterSprayWeekDays,
  ordinaryDecorationIds,
  paradeItemPlaces,
  paradeItemPlacesUsed,
  withGlitterSpray,
} from './tackShop/services/paradeDecorationPlaces.mjs';
// Equoria-gfgdh: the grooming products active on a horse, for the Conformation Show score.
// Equoria-ool9i: the rules of using one, and what the horse reads send.
export {
  activeGroomingProducts,
  groomingLastDayIfUsedOn,
  groomingLines,
  groomingProductByItemId,
  groomingProductRefusal,
  groomingProducts,
  groomingProductsOn,
  groomingProductUsedWords,
  withGroomingProduct,
} from './tackShop/services/groomingProducts.mjs';
export { usableUnits, withoutOneItem } from './inventory/services/withoutOneItem.mjs';
// Equoria-s6ctz: the one theme-item release gate (Premium T-13, Seasonal T-12). Every writer
// that publishes or awards a theme piece calls it, the show-prize writer included.
export {
  assertThemeItemReleasable,
  isThemeItemReleasable,
  themeItemReleaseProblem,
  ThemeItemNotReleasableError,
} from './tackShop/services/themeItemReleaseGate.mjs';
// Equoria-szhht: crafted tack's effect text through a port the app layer fills.
export {
  authoredTackName,
  registerCraftedTackDefinitions,
  withCurrentTackEffect,
} from './tackShop/services/craftedTackPort.mjs';

// Equoria-e31ko.4: Bridleway Clothiers reaches the users module's wardrobe grant through a
// port the app layer fills (users imports grooms and horses, which import economy).
export { registerClothiersGrant } from './clothiers/services/clothiersGrantPort.mjs';

// Equoria-li9s4.13: the Premium Shop's one switch (Horses sells two of its goods).
export {
  premiumShopOpenSetting,
  requirePremiumShopOpen,
} from './premiumShop/services/premiumShopSwitch.mjs';

// Equoria-m1wpx: items a player is given rather than buys (the weekly reward claim and the
// show-prize writer call it; the Premium Shop is meant to).
export {
  grantInventoryItemTx,
  InventoryGrantRefusedError,
} from './inventory/services/inventoryGrant.mjs';

// Equoria-m1wpx (owner ruling Q-DESK-661): owed weekly rewards are granted automatically by
// the nightly job (services/jobs/owedWeeklyRewardsJob.mjs).
// Equoria-y82j8: the Seasonal Events strip (app/queries/seasonalComingUpQuery.mjs) says when
// the week ends only while the player has a week to see, by the page's own read.
export {
  getWeeklyRewardView,
  grantOwedWeeklyRewards,
} from './inventory/services/weeklyRewardClaim.mjs';

// Equoria-ni6lx: the monthly theme's Parades reach the competition module through a port the
// app layer fills (competition imports economy, so not the other way).
export { registerThemeParades } from './inventory/services/themeParadePort.mjs';

// Equoria-4m2ca.2: the hourly seasonal job reminds the Head Admin of an unpublished month.
export { remindOfUnpublishedTheme } from './inventory/services/themeReminder.mjs';

// Equoria-4m2ca.4: the News entries due for the month's crafts.
export { collectSeasonalCraftNews } from './inventory/services/themeCraftNews.mjs';
