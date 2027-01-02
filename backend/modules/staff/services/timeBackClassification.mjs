/**
 * Outage time-back: every DateTime field in the schema, classified
 * (Equoria-puj1e.5, docs/features/admin-time-back.md "Rulebook", invariant 7).
 *
 * Generated from the 2026-10-06 owner-approved code survey and re-checked
 * against the schema on 2026-11-18. Every DateTime field in the schema belongs
 * in exactly one of these lists: when a new DateTime column ships, decide
 * whether an outage gives its time back and add it here. A pastEvent or
 * pendingDeadline field also needs its moving rule in timeBackRules.mjs
 * (Equoria-t6d58); staffTimeBackClassificationParity.test.mjs checks both.
 *
 * - pastEvent (rule 1): an anchor whose elapsed time drives play. Moved by the
 *   pause; a value inside the window lands on the window's end.
 * - pendingDeadline (rule 2): a future unlock or close time. Moved only when
 *   it was still ahead at the outage start; nothing already finished re-locks.
 * - neverMoved (rule 4): security, accounting, records, history displays,
 *   scheduling and housekeeping. Never touched.
 * - unruled: added to the schema after the owner's survey and not yet ruled on.
 *   Not moved (as neverMoved) until the owner decides; the time-back preview
 *   names them so the owner can see what was left alone. Empty since owner
 *   ruling q383 (2026-11-18): hunger, rider unpaid-fee and free-agent time,
 *   rider retirement notices, Hall of Fame voting rounds and a foal's final
 *   development day get the time back like every other game clock.
 *
 * Rule 3 (job counters) moves integers, not DateTime fields; see
 * timeBackRules.mjs.
 */

export const pastEventFields = Object.freeze([
  'Horse.dateOfBirth',
  'Horse.lastBredDate',
  'Horse.inFoalSinceDate',
  'Horse.lastVettedDate',
  'Horse.lastGroomed',
  'Horse.lastShod',
  'Horse.lastFedDate',
  'TrainingLog.trainedAt',
  'GroomAssignment.createdAt',
  'GroomAssignment.startDate',
  'GroomInteraction.timestamp',
  'GroomInteraction.createdAt',
  // Equoria-kst75 (q383): a trainer care day is read from the assignment's start and, once ended, its
  // updatedAt (the day it ended), so both anchors move with an outage like a groomed day does.
  'TrainerAssignment.startDate',
  'TrainerAssignment.updatedAt',
  'StaffMarketplaceState.lastRefresh',
  // Owner ruling q383 (2026-11-18).
  'Horse.hungerSince',
  'Rider.freeAgentSince',
  'GroomRetirementSchedule.noticeSentAt',
  'RiderRetirementSchedule.noticeSentAt',
  'Horse.traitRevealCompletedAt',
  // Equoria-0p4lt (for Equoria-1q1bz.1): when a player took a premium job; the wait to change it
  // runs from here.
  'PlayerJob.pickedAt',
]);

export const pendingDeadlineFields = Object.freeze([
  'Horse.trainingCooldown',
  'Show.closeDate',
  'Show.runDate',
  'ClubElection.startsAt',
  'ClubElection.endsAt',
  'Groom.feeUnpaidSince',
  // Owner ruling q383 (2026-11-18).
  'Rider.feeUnpaidSince',
  'HallOfFameRound.startsAt',
  'HallOfFameRound.endsAt',
  // Equoria-m1wpx (owner ruling Q-DESK-581, 2026-12-11): a waiting weekly reward gets the
  // lost time added to its claim deadline. Each fully covered week is also owed once to
  // the accounts that existed before it ended and had not claimed (a later bead).
  'WeeklyTaskSet.claimClosesAt',
  // Equoria-0p4lt (for Equoria-hoawb.1): a membership running when the outage began gets the lost
  // time added to its end.
  'PremiumMembership.endsAt',
  // Equoria-sanaf (for Equoria-1zgbx.1): the last moment to make a quarter's Club Prestige pennant.
  'ClubPrestigeQuarter.closesAt',
]);

export const unruledFields = Object.freeze([]);

export const neverMovedFields = Object.freeze([
  // Equoria-zo8qx: a barn's creation time is a record, never a game clock.
  'CustomBarn.createdAt',
  'User.passwordChangedAt',
  'User.dateOfBirth',
  'User.groomSalaryGracePeriod',
  'User.emailVerifiedAt',
  'User.createdAt',
  'User.updatedAt',
  'Notification.createdAt',
  'Horse.createdAt',
  'Horse.updatedAt',
  'Groom.hiredDate',
  'Groom.retirementTimestamp',
  'Groom.createdAt',
  'Groom.updatedAt',
  'GroomRetirementSchedule.assignedAt',
  'GroomEngagement.startedAt',
  'GroomEngagement.endedAt',
  'GroomAssignment.endDate',
  'GroomAssignment.updatedAt',
  'Show.openDate',
  'Show.executedAt',
  'Show.claimedAt',
  'Show.createdAt',
  'Show.updatedAt',
  'SystemAccount.createdAt',
  'SystemAccount.updatedAt',
  'CompetitionResult.runDate',
  'CompetitionResult.createdAt',
  'CompetitionResult.viewedAt',
  'FoalDevelopment.lastInteractionAt',
  'FoalDevelopment.createdAt',
  'FoalDevelopment.updatedAt',
  'FoalActivity.createdAt',
  'XpEvent.timestamp',
  'RefreshToken.expiresAt',
  'RefreshToken.lastActivityAt',
  'RefreshToken.createdAt',
  'RefreshToken.updatedAt',
  'EmailVerificationToken.expiresAt',
  'EmailVerificationToken.createdAt',
  'EmailVerificationToken.usedAt',
  'PasswordResetToken.expiresAt',
  'PasswordResetToken.usedAt',
  'PasswordResetToken.createdAt',
  'UserTransaction.createdAt',
  // Equoria-e31ko.1: when a wardrobe piece was granted is a record, never a game clock.
  'AttireEntry.createdAt',
  // Equoria-0p4lt: token and material ledger rows, a membership's start and the moment the Owner
  // ended it, and when a shelf was made or a piece listed are records, never game clocks.
  'PremiumTokenEntry.createdAt',
  'PremiumMembership.startsAt',
  'PremiumMembership.endedAt',
  'PremiumMembership.createdAt',
  'PremiumMembership.updatedAt',
  'ShopShelf.createdAt',
  'ShopShelfPiece.listedAt',
  'CraftingMaterialEntry.createdAt',
  'HorseXpEvent.timestamp',
  // Equoria-jyf8c ledger: settledAt only orders a horse's prestige events (streaks); a record, never a game clock.
  'HorsePrestigeEvent.settledAt',
  'HorsePrestigeEvent.createdAt',
  // Equoria-jyf8c.2, Equoria-jyf8c.7, Equoria-o9d15: when a show ran, and when a rank or an award
  // was reached, are permanent records, never game clocks.
  'HorsePrestigeEvent.ranAt',
  'HorsePrestigeRank.reachedAt',
  'HorsePrestigeRank.createdAt',
  // Equoria-bh5ex: when an owner was told of a rank is a permanent record too.
  'HorsePrestigeRank.ownerToldAt',
  'HorsePrestigeAward.awardedAt',
  'HorsePrestigeAward.createdAt',
  // Equoria-c72yq/tszxl: when a player dismissed a foal's birth card is a record, never a game clock.
  'HorseBirthCardSeen.seenAt',
  'GroomSalaryPayment.paymentDate',
  'GroomSalaryPayment.createdAt',
  'GroomSalaryPayment.updatedAt',
  'TraitHistoryLog.timestamp',
  'TraitHistoryLog.createdAt',
  'TraitHistoryLog.updatedAt',
  'GroomHorseSynergy.lastAssignedAt',
  'GroomHorseSynergy.createdAt',
  'GroomHorseSynergy.updatedAt',
  // Equoria-40uae: the rider and trainer familiarity pairs are the same kind of
  // record as the groom pair above. Their days accrue by Eastern game-day index
  // (an Int), so no clock of play reads these.
  'HorseRiderRelationship.firstAssignedAt',
  'HorseRiderRelationship.lastAssignedAt',
  'HorseRiderRelationship.createdAt',
  'HorseRiderRelationship.updatedAt',
  'HorseTrainerRelationship.firstAssignedAt',
  'HorseTrainerRelationship.lastAssignedAt',
  'HorseTrainerRelationship.createdAt',
  'HorseTrainerRelationship.updatedAt',
  'GroomAssignmentLog.assignedAt',
  'GroomAssignmentLog.unassignedAt',
  'GroomAssignmentLog.createdAt',
  'GroomAssignmentLog.updatedAt',
  'GroomLegacyLog.createdAt',
  'Rider.createdAt',
  // Equoria-cs5sh.3: when a player hired the rider is a record, like Groom.hiredDate.
  'Rider.hiredAt',
  // Equoria-75ypl.1: when a rider retired, when it was chosen for the rider Hall of Fame and when
  // its keepsake was given are records. The date names the Eastern month it retired in.
  'Rider.retiredAt',
  'RiderHallOfFameEntry.chosenAt',
  'RiderHallOfFameEntry.keepsakeGrantedAt',
  'Rider.updatedAt',
  'RiderGrowthProfile.createdAt',
  'RiderGrowthProfile.updatedAt',
  'GroomGrowthProfile.createdAt',
  'GroomGrowthProfile.updatedAt',
  'RiderSalaryPayment.paymentDate',
  'RiderSalaryPayment.createdAt',
  'RiderAssignment.startDate',
  'RiderAssignment.createdAt',
  'RiderAssignment.updatedAt',
  'Trainer.createdAt',
  'Trainer.updatedAt',
  'TrainerAssignment.createdAt',
  'ForumThread.lastActivityAt',
  'ForumThread.createdAt',
  'ForumPost.createdAt',
  // Equoria-puj1e.3 (q381/q382): word-list entries and post reports are records.
  'ForumWord.createdAt',
  'ForumReport.createdAt',
  'ForumReport.decidedAt',
  'DirectMessage.createdAt',
  // Equoria-89c8x: a player's block or mute is a community record with no
  // expiry; the dates only say since when it stands (the block list's "since").
  'PlayerBlock.createdAt',
  'PlayerBlock.updatedAt',
  // Equoria-aqxv4.3: when a player starred a horse for sale only orders their own list.
  'HorseShortlist.createdAt',
  // Equoria-0p4lt (for Equoria-korit.1): when a friend request was sent and since when two players
  // are friends are records.
  'Friendship.requestedAt',
  'Friendship.friendsSince',
  'Friendship.createdAt',
  'Friendship.updatedAt',
  'Club.createdAt',
  'ClubMembership.joinedAt',
  'ClubBallot.createdAt',
  'HorseSale.soldAt',
  'ShowEntry.createdAt',
  'CronRunLog.startedAt',
  'CronRunLog.finishedAt',
  'CronRunLog.createdAt',
  'AuditLog.createdAt',
  'DocCoverageSnapshot.capturedAt',
  'StaffActionLog.createdAt',
  'GameControl.heldAt',
  'GameControl.updatedAt',
  'TimeBack.windowStart',
  'TimeBack.windowEnd',
  'TimeBack.appliedAt',
  'TimeBack.reversedAt',
  // Equoria-puj1e.5 (Codex r2 #2/#3): the career-week record and since when it is complete.
  'StaffCareerTick.tickedAt',
  'StaffCareerTickLedger.completeSince',
  'StaffCheckinCode.expiresAt',
  'StaffCheckinCode.usedAt',
  'StaffCheckinCode.retiredAt',
  'StaffCheckinCode.createdAt',
  'PlayerLoginCode.expiresAt',
  'PlayerLoginCode.usedAt',
  'PlayerLoginCode.retiredAt',
  'PlayerLoginCode.createdAt',
  'StaffTrustedDevice.expiresAt',
  'StaffTrustedDevice.revokedAt',
  'StaffTrustedDevice.createdAt',
  'StaffTicket.createdAt',
  'StaffTicket.updatedAt',
  'OwnerFiling.importedAt',
  'OwnerFiling.createdAt',
  'StaffTicketReply.createdAt',
  'EmailOutbox.nextAttemptAt',
  'EmailOutbox.claimedAt',
  'EmailOutbox.sentAt',
  'EmailOutbox.createdAt',
  'EmailOutbox.updatedAt',
  'BreedingRecord.createdAt',
  'BreedingRecord.resolvedAt',
  'NewsItem.endsAt',
  'NewsItem.publishAt',
  'NewsItem.createdAt',
  'NewsItem.updatedAt',
  'ConductRecord.endsAt',
  'ConductRecord.createdAt',
  'LoginSighting.firstSeenAt',
  'LoginSighting.lastSeenAt',
  'ConductBlock.createdAt',
  'UserPresence.lastActiveAt',
  // q383 (2026-11-18): the Hall of Fame week names (00:00 Eastern Sunday) are
  // labels, not clocks: the round's voting time is startsAt/endsAt, and a
  // round's weekStart is the unique one-round-per-week key. The rider
  // retirement roll time is a record, like GroomRetirementSchedule.assignedAt.
  'HallOfFameNomination.weekStart',
  'HallOfFameRound.weekStart',
  'RiderRetirementSchedule.assignedAt',
  'HallOfFameNomination.createdAt',
  'HallOfFameRound.closedAt',
  'HallOfFameVote.createdAt',
  'HallOfFameInduction.inductedAt',
  // Equoria-m1wpx (Q-DESK-581): the theme and weekly task tables are records. A week is a
  // calendar week, not a clock of play, so an outage moves no week, progress row or claim
  // time; it owes the week's reward instead and moves only the claim deadline above.
  'SeasonalTheme.publishedAt',
  // Equoria-ni6lx (Q-DESK-968): the mark that the game already opened the month's Parades. Each
  // Parade's own closing time is the clock; moving this mark would move nothing a player waits for.
  'SeasonalTheme.paradesOpenedAt',
  'SeasonalTheme.createdAt',
  'SeasonalTheme.updatedAt',
  // Equoria-0p4lt (for Equoria-4m2ca.3): when a theme show's piece and token were given.
  'SeasonalThemeShow.prizeGivenAt',
  'SeasonalThemeShow.tokenGivenAt',
  'WeeklyTaskSet.createdAt',
  'WeeklyTaskProgress.occurredAt',
  'WeeklyTaskProgress.createdAt',
  'WeeklyTaskCompletion.completedAt',
  'WeeklyRewardClaim.claimedAt',
  // Q-DESK-581: when an owed reward was written; the time-back that wrote it is the row's timeBackId.
  'WeeklyRewardOwed.createdAt',
  // Equoria-yu25a (Q-DESK-800): the club treasury's last paid game week (Monday 00:00 Eastern).
  // A calendar week is a record, not a clock of play (as Q-DESK-581 above); the weekly pay job
  // already pays every week begun since this mark, so an outage costs a club nothing. Moving it
  // forward would skip pay weeks.
  'Club.treasuryPaidWeekStart',
  // Equoria-sanaf: when a team was made and filled, a breeder's standing reached, a club named for a
  // quarter, and a pennant made or put on sale are records, never game clocks.
  'ShowTeam.filledAt',
  'ShowTeam.createdAt',
  'BreederStanding.reachedAt',
  'BreederStanding.createdAt',
  'ClubPrestigeQuarter.namedAt',
  'ClubPrestigePiece.madeAt',
  'ClubPrestigePiece.listedAt',
  // Equoria-omqzc.4: when a Breeding Specialist's report was written is a record.
  'SpecialistReport.createdAt',
]);

/** 'Model.field' -> 'pastEvent' | 'pendingDeadline' | 'neverMoved' | 'unruled'. */
export const dateTimeClassification = Object.freeze(
  Object.fromEntries([
    ...pastEventFields.map(key => [key, 'pastEvent']),
    ...pendingDeadlineFields.map(key => [key, 'pendingDeadline']),
    ...neverMovedFields.map(key => [key, 'neverMoved']),
    ...unruledFields.map(key => [key, 'unruled']),
  ]),
);
