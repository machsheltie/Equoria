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
import { EventEmitter } from 'events';
import { query } from 'express-validator';
import { handleValidationErrors, sanitizeRequestData } from '../middleware/validationErrorHandler.mjs';
import { requestBodySecurityErrorHandler } from '../middleware/requestBodySecurity/wiring.mjs';
import { RequestBodySecurityError } from '../middleware/requestBodySecurity/errors.mjs';
import { createResourceManagementMiddleware, requestTimeoutMiddleware } from '../middleware/resourceManagement.mjs';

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

  it('404 handler log masks the token (real logger chain)', () => {
    const handler = createNotFoundHandler({ spaHtml: null, logger });
    handler(buildReq(verifyUrl), buildRes());
    expectMasked();
  });

  it('validation failure log masks the token', async () => {
    const req = { ...buildReq(verifyUrl), query: { page: 'notANumber' } };
    await query('page').isInt().run(req);
    handleValidationErrors(req, buildRes(), () => {});
    expectMasked();
  });

  it('sanitization debug log masks the token', async () => {
    const previousLevel = logger.level;
    logger.level = 'debug';
    try {
      const req = { ...buildReq(verifyUrl), query: { page: '2' } };
      await query('page').isInt().run(req);
      sanitizeRequestData(req, buildRes(), () => {});
      expectMasked();
    } finally {
      logger.level = previousLevel;
    }
  });

  it('request body security rejection log masks the token', () => {
    requestBodySecurityErrorHandler(
      new RequestBodySecurityError('bad body'),
      buildReq(verifyUrl),
      buildRes(),
      () => {},
    );
    expectMasked();
  });

  describe('resource management logs', () => {
    const buildEmitterReq = () => {
      const req = new EventEmitter();
      Object.assign(req, buildReq(verifyUrl), { headers: {} });
      return req;
    };
    const buildEmitterRes = () => {
      const res = new EventEmitter();
      Object.assign(res, buildRes(), {
        setHeader() {},
      });
      return res;
    };

    it('slow request warning masks the token', () => {
      const middleware = createResourceManagementMiddleware({ performanceThreshold: -1 });
      const req = buildEmitterReq();
      const res = buildEmitterRes();
      middleware(req, res, () => {});
      res.emit('finish');
      expect(capturedLines.join('\n')).toContain('Slow request detected');
      expectMasked();
    });

    it('high memory warning masks the token', () => {
      const middleware = createResourceManagementMiddleware({
        performanceThreshold: 1e12,
        memoryThreshold: -1e12,
      });
      const req = buildEmitterReq();
      const res = buildEmitterRes();
      middleware(req, res, () => {});
      res.emit('finish');
      expect(capturedLines.join('\n')).toContain('High memory usage');
      expectMasked();
    });

    it('performance metrics debug log masks the token', () => {
      const previousLevel = logger.level;
      logger.level = 'debug';
      try {
        const middleware = createResourceManagementMiddleware({
          performanceThreshold: 1e12,
          logResourceUsage: true,
        });
        const req = buildEmitterReq();
        const res = buildEmitterRes();
        middleware(req, res, () => {});
        res.emit('finish');
        expect(capturedLines.join('\n')).toContain('Request completed');
        expectMasked();
      } finally {
        logger.level = previousLevel;
      }
    });

    it('timeout warning masks the token', async () => {
      const middleware = requestTimeoutMiddleware(5);
      const req = buildEmitterReq();
      const res = buildEmitterRes();
      middleware(req, res, () => {});
      await new Promise(resolve => setTimeout(resolve, 60));
      res.emit('finish');
      expect(capturedLines.join('\n')).toContain('Request timeout');
      expectMasked();
    });
  });
});

describe('maskSensitiveQueryInUrl copes with an address that has no prototype (Equoria-80ot6 round 1)', () => {
  it('does not throw for Object.create(null) and still masks request log lines', () => {
    const noProto = Object.create(null);
    expect(() => maskSensitiveQueryInUrl(noProto)).not.toThrow();

    const lines = [];
    const transport = new winston.transports.Stream({
      stream: new Writable({
        write(chunk, _encoding, callback) {
          lines.push(chunk.toString());
          callback();
        },
      }),
    });
    logger.add(transport);
    try {
      const req = {
        method: 'GET',
        originalUrl: noProto,
        url: noProto,
        ip: '203.0.113.42',
        body: {},
        query: {},
        params: {},
        get: () => undefined,
      };
      expect(() => errorRequestLogger(new Error('boom'), req, { statusCode: 500 }, () => {})).not.toThrow();
      expect(lines.length).toBeGreaterThan(0);
    } finally {
      logger.remove(transport);
    }
  });
});
