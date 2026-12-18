/**
 * Equoria-80ot6: sign-in link codes (email verification and email-change
 * ?token= addresses) must not reach the log transport in full. The real
 * winston chain is captured through a Stream transport, as in
 * requestLogger-redaction.test.mjs; nothing internal is mocked.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { Writable } from 'stream';
import winston from 'winston';
import logger from '../utils/logger.mjs';
import { requestLogger, errorRequestLogger, maskSensitiveQueryInUrl } from '../middleware/requestLogger.mjs';
import errorHandler from '../middleware/errorHandler.mjs';
import { createNotFoundHandler } from '../middleware/notFoundHandler.mjs';

const tokenValue = 'abc123';
const verifyUrl = `/api/v1/auth/verify-email?token=${tokenValue}`;
const maskedVerifyUrl = '/api/v1/auth/verify-email?token=[REDACTED]';

describe('logged request addresses mask token-like query values (Equoria-80ot6)', () => {
  let capturedLines;
  let captureTransport;

  beforeEach(() => {
    capturedLines = [];
    const captureStream = new Writable({
      write(chunk, _encoding, callback) {
        capturedLines.push(chunk.toString().replace(/\n$/, ''));
        callback();
      },
    });
    captureTransport = new winston.transports.Stream({ stream: captureStream });
    logger.add(captureTransport);
  });

  afterEach(() => {
    logger.remove(captureTransport);
  });

  const buildReq = originalUrl => ({
    method: 'GET',
    originalUrl,
    url: originalUrl,
    ip: '203.0.113.42',
    user: undefined,
    body: {},
    query: {},
    params: {},
    get: header => (header === 'User-Agent' ? 'curl/8.0' : undefined),
  });

  const buildRes = () => ({
    statusCode: 200,
    headersSent: false,
    end() {},
    status() {
      return this;
    },
    json() {
      return this;
    },
  });

  const expectMasked = () => {
    const joined = capturedLines.join('\n');
    expect(joined).not.toContain(tokenValue);
    expect(joined).toContain(maskedVerifyUrl);
  };

  it('maskSensitiveQueryInUrl masks token and code, keeps path and other keys', () => {
    expect(maskSensitiveQueryInUrl('/a/b?token=abc123&page=2&code=987654')).toBe(
      '/a/b?token=[REDACTED]&page=2&code=[REDACTED]',
    );
    expect(maskSensitiveQueryInUrl('/a/b?access_token=x1&tokenization=ok')).toBe(
      '/a/b?access_token=[REDACTED]&tokenization=ok',
    );
    expect(maskSensitiveQueryInUrl('/a/b#frag')).toBe('/a/b#frag');
    expect(maskSensitiveQueryInUrl(undefined)).toBeUndefined();
  });

  it('request log (start and finish lines) masks the token', () => {
    const res = buildRes();
    requestLogger(buildReq(verifyUrl), res, () => {});
    res.end();
    expect(capturedLines.length).toBeGreaterThanOrEqual(2);
    expectMasked();
  });

  it('error request log masks the token', () => {
    errorRequestLogger(new Error('boom'), buildReq(verifyUrl), buildRes(), () => {});
    expectMasked();
  });

  it('global error handler log masks the token', () => {
    errorHandler(new Error('boom'), buildReq(verifyUrl), buildRes(), () => {});
    expectMasked();
  });

  it('404 handler log masks the token', () => {
    const lines = [];
    const handler = createNotFoundHandler({ spaHtml: null, logger: { warn: m => lines.push(m) } });
    handler(buildReq(verifyUrl), buildRes());
    expect(lines.join('\n')).not.toContain(tokenValue);
    expect(lines.join('\n')).toContain(maskedVerifyUrl);
  });
});
