/**
 * Sign-up first/last name length rules match the server (Equoria-2x6yi).
 *
 * backend/modules/auth/routes/authRoutes.mjs validates firstName and lastName
 * with `.trim().isLength({ min: 1, max: 50 })`. express-validator's isLength
 * counts surrogate pairs (emoji) and emoji variation selectors as one
 * character, after trimming whitespace.
 *
 * Previously firstNameSchema and lastNameSchema checked `.min(1)` and
 * `.max(50)` before `.trim()`, and `.max(50)` counted raw code points rather
 * than `characterCount`, so style-marked emoji (e.g. `🏷️`, `❤️`) and 50
 * characters with surrounding spaces were rejected on the page while
 * whitespace-only strings slipped past it.
 */

import { describe, it, expect } from 'vitest';
import { firstNameSchema, lastNameSchema, registerSchema } from '../validation-schemas';

const horse = '🐎';
const styledEmoji = '🏷️';

const nameFields = [
  {
    field: 'firstName',
    schema: firstNameSchema,
    requiredMessage: 'First name is required',
    maxMessage: 'First name must be at most 50 characters',
  },
  {
    field: 'lastName',
    schema: lastNameSchema,
    requiredMessage: 'Last name is required',
    maxMessage: 'Last name must be at most 50 characters',
  },
] as const;

describe.each(nameFields)(
  '$field length and trimming match the server',
  ({ schema, requiredMessage, maxMessage }) => {
    it('accepts 50 emoji (100 UTF-16 units, 50 server characters)', () => {
      const fiftyEmoji = horse.repeat(50);
      const result = schema.safeParse(fiftyEmoji);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe(fiftyEmoji);
      }
    });

    it('refuses 51 emoji with the max-length message', () => {
      const result = schema.safeParse(horse.repeat(51));
      expect(result.success).toBe(false);
      const messages = result.success ? [] : result.error.issues.map((issue) => issue.message);
      expect(messages).toContain(maxMessage);
    });

    it('counts emoji with style marks the same way as the server', () => {
      expect(schema.safeParse(styledEmoji.repeat(50)).success).toBe(true);
      const over = schema.safeParse(styledEmoji.repeat(51));
      expect(over.success).toBe(false);
      const messages = over.success ? [] : over.error.issues.map((issue) => issue.message);
      expect(messages).toContain(maxMessage);
    });

    it('trims before counting so 50 letters with a trailing space is accepted', () => {
      const fiftyLetters = 'a'.repeat(50);
      const result = schema.safeParse(`${fiftyLetters} `);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe(fiftyLetters);
      }
    });

    it('trims surrounding spaces around 50 emoji', () => {
      const fiftyEmoji = horse.repeat(50);
      const result = schema.safeParse(`  ${fiftyEmoji}  `);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe(fiftyEmoji);
      }
    });

    it('refuses three spaces with the required message', () => {
      const result = schema.safeParse('   ');
      expect(result.success).toBe(false);
      const messages = result.success ? [] : result.error.issues.map((issue) => issue.message);
      expect(messages).toEqual([requiredMessage]);
    });

    it('refuses an empty string with the required message', () => {
      const result = schema.safeParse('');
      expect(result.success).toBe(false);
      const messages = result.success ? [] : result.error.issues.map((issue) => issue.message);
      expect(messages).toEqual([requiredMessage]);
    });
  }
);

describe('registerSchema applies the server-matching name rules to both fields', () => {
  const baseRegistration = {
    email: 'rider@example.com',
    username: 'starRider',
    password: 'StrongPassword1!',
    confirmPassword: 'StrongPassword1!',
    firstName: 'Ada',
    lastName: 'Lovelace',
    dateOfBirth: '1995-06-15',
  };

  it('accepts 50 emoji in firstName and 50 letters + trailing space in lastName', () => {
    const result = registerSchema.safeParse({
      ...baseRegistration,
      firstName: horse.repeat(50),
      lastName: `${'b'.repeat(50)} `,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.firstName).toBe(horse.repeat(50));
      expect(result.data.lastName).toBe('b'.repeat(50));
    }
  });

  it('refuses whitespace-only names on registerSchema', () => {
    const result = registerSchema.safeParse({
      ...baseRegistration,
      firstName: '   ',
      lastName: '   ',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const byField = Object.fromEntries(
        result.error.issues.map((issue) => [String(issue.path[0]), issue.message])
      );
      expect(byField.firstName).toBe('First name is required');
      expect(byField.lastName).toBe('Last name is required');
    }
  });
});
