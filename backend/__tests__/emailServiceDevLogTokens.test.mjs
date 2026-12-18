/**
 * Equoria-80ot6 round 1: the development/test "not sent" log lines of the
 * verification and password-reset emails must not carry the ?token= value.
 * Real emailService, real winston chain captured through a Stream transport.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { Writable } from 'stream';
import winston from 'winston';
import logger from '../utils/logger.mjs';
import { sendVerificationEmail, sendPasswordResetEmail } from '../utils/emailService.mjs';

const tokenValue = 'tok3nSecretValue99';

describe('email dev-mode log lines mask the link token (Equoria-80ot6)', () => {
  let lines;
  let transport;
  let previousLevel;

  beforeEach(() => {
    lines = [];
    previousLevel = logger.level;
    logger.level = 'info';
    transport = new winston.transports.Stream({
      stream: new Writable({
        write(chunk, _encoding, callback) {
          lines.push(chunk.toString());
          callback();
        },
      }),
    });
    logger.add(transport);
  });

  afterEach(() => {
    logger.remove(transport);
    logger.level = previousLevel;
  });

  it('verification email log masks the token and keeps the address', async () => {
    await sendVerificationEmail('rider@example.com', tokenValue, { username: 'rider' });
    const joined = lines.join('\n');
    expect(joined).toContain('Email verification (DEV MODE - not sent)');
    expect(joined).not.toContain(tokenValue);
    expect(joined).toContain('?token=[REDACTED]');
  });

  it('password reset email log masks the token and keeps the address', async () => {
    await sendPasswordResetEmail('rider@example.com', tokenValue, { username: 'rider' });
    const joined = lines.join('\n');
    expect(joined).toContain('Password reset email (DEV MODE - not sent)');
    expect(joined).not.toContain(tokenValue);
    expect(joined).toContain('?token=[REDACTED]');
  });
});
