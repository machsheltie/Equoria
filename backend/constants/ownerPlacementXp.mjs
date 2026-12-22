/**
 * The player XP a placing earns the player who entered the horse: 20/15/10 for 1st/2nd/3rd
 * (BIBLE 13:86-88), nothing below, never doubled. The show payout awards it
 * (competitionRewards.mjs); the leaderboards and the public player profile take it off again
 * while the show is still paying (Equoria-g31m4).
 */
export const ownerPlacementXp = Object.freeze({ 1: 20, 2: 15, 3: 10 });
