/**
 * How long a player's own profile and barn texts may be. The server checks the same numbers
 * (backend/constants/profileTextLimits.mjs, modules/auth/validators/stableName.mjs,
 * modules/horses/services/customBarnService.mjs). The bio is counted by characterCount, the two
 * names by code points (lib/utils/textLength.ts), as the server counts them.
 */
export const bioMaxLength = 500;
export const usernameMinLength = 3;
export const usernameMaxLength = 30;
export const stableNameMinLength = 3;
export const stableNameMaxLength = 40;
// The server refuses a longer typed name before cleaning it.
export const stableNameRawMaxLength = 200;
export const barnNameMaxLength = 40;
