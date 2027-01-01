/**
 * The checks on every text a player sends to the message board, messages and clubs
 * (Equoria-g8g7t). The type comes first: trimming turns some other values into text, and leaves a
 * list a list.
 */

import { validationResult } from 'express-validator';
import { isSavableText } from '../../../constants/savableText.mjs';
import logger from '../../../utils/logger.mjs';

/** The reason checkText gives for a text over its limit. */
const overLimit = / max \d+ chars$/;

/** One field of at most `max` characters, saved trimmed. `chain` is body(...) or query(...). */
export const checkText = (chain, name, max) =>
  chain
    .custom(isSavableText)
    .withMessage(`${name} must be text`)
    .bail()
    .trim()
    .isLength({ max })
    .withMessage(`${name} max ${max} chars`);

/** The same, and it may not be empty. */
export const checkRequiredText = (chain, name, max) =>
  checkText(chain, name, max).notEmpty().withMessage(`${name} is required`);

/**
 * A list of at most `maxTags` tags of 1 to `maxLength` characters, saved trimmed. One check for the
 * whole list, so a refusal names `tags` and never a key the player sent.
 */
export const checkTags = (chain, maxTags, maxLength) =>
  chain
    .isArray({ max: maxTags })
    .withMessage(`up to ${maxTags} tags`)
    .bail()
    .custom(tags => tags.every(isSavableText))
    .withMessage('each tag must be text')
    .bail()
    .customSanitizer(tags => tags.map(tag => tag.trim()))
    .custom(tags => tags.every(tag => tag !== '' && Array.from(tag).length <= maxLength))
    .withMessage(`each tag is 1 to ${maxLength} chars`);

/**
 * Answers 400 when a check before it failed. Only the field and the reason are sent and logged,
 * never the refused value. `code` names the refusal for a page that must tell it from another 400;
 * `tooLongCode`, when given, does so for a text over its limit (Equoria-55eo6).
 */
export const refuseInvalid = (routes, code, tooLongCode) => (req, res, next) => {
  const errors = validationResult(req);
  if (errors.isEmpty()) {
    return next();
  }
  const problems = errors.array().map(({ msg, path }) => ({ msg, path }));
  const tooLong = problems.some(({ msg }) => overLimit.test(msg));
  const named = (tooLong && tooLongCode) || code;
  logger.warn(`[${routes}] Validation errors: ${JSON.stringify(problems)}`);
  return res.status(400).json({
    success: false,
    message: 'Validation failed',
    ...(named ? { code: named } : {}),
    errors: problems,
  });
};
