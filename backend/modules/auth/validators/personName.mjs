/**
 * The one rule for a player's first or last name, at sign-up and on the profile (Equoria-h67fe).
 */

import { body } from 'express-validator';
import { isSavableText } from '../../../constants/savableText.mjs';

export const personName = (field, label, { optional = false } = {}) => {
  const lengthMessage = `${label} must be between 1 and 50 characters`;
  const chain = body(field);
  if (optional) {
    chain.optional();
  }
  // The text checks come first and stop the chain: trim would turn a number or object into text.
  return chain
    .custom(value => typeof value === 'string')
    .withMessage(lengthMessage)
    .bail()
    .custom(isSavableText)
    .withMessage(`${label} has a character that cannot be saved`)
    .bail()
    .trim()
    .isLength({ min: 1, max: 50 })
    .withMessage(lengthMessage)
    .escape();
};
