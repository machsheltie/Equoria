/**
 * How long a show's name and description may be, for player shows and club shows alike
 * (Equoria-g8g7t). The pages' boxes stop at or before these numbers.
 */

import { isSavableText } from '../../../constants/savableText.mjs';

export const showNameMinLength = 2;
export const showNameMaxLength = 100;
export const showDescriptionMaxLength = 500;

/** What is wrong with a show's text, in words for the player, or null. */
export function showTextProblem({ name, description }) {
  if (typeof name !== 'string' || name.trim().length < showNameMinLength) {
    return `Show name must be at least ${showNameMinLength} characters`;
  }
  if (name.trim().length > showNameMaxLength) {
    return `Show name can be at most ${showNameMaxLength} characters`;
  }
  if (!isSavableText(name)) {
    return 'Show name has a character that cannot be saved';
  }
  if (description === undefined || description === null) {
    return null;
  }
  if (typeof description !== 'string') {
    return 'Description must be text';
  }
  if (description.length > showDescriptionMaxLength) {
    return `Description can be at most ${showDescriptionMaxLength} characters`;
  }
  return isSavableText(description) ? null : 'Description has a character that cannot be saved';
}
