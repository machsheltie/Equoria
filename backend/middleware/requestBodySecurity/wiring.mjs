import { AppError } from '../../errors/index.mjs';
import logger from '../../utils/logger.mjs';
import { RequestBodySecurityError } from './errors.mjs';
import { unexpectedScannerLogPrefix, sanitizeForLog } from './logging.mjs';
import { maxDepthResolution } from './limits.mjs';
import { scanJsonBody } from './jsonScanner.mjs';
import { assertNoPollutingKeys } from './walker.mjs';
import { scanQuery } from './queryScanner.mjs';
import { detectDuplicateUrlEncodedKeys } from './urlEncodedScanner.mjs';
import { maskSensitiveQueryInUrl } from '../requestLogger.mjs';

if (maxDepthResolution.log) {
  logger.error(maxDepthResolution.log.message, maxDepthResolution.log.context);
}

function logUnexpectedScannerError(error) {
  logger.warn(unexpectedScannerLogPrefix, {
    unexpected: true,
    errorClass: sanitizeForLog(error?.constructor?.name, 128),
    message: sanitizeForLog(error?.message, 256),
    stack: sanitizeForLog(error?.stack, 2048),
  });
}

export function verifyJsonBody(req, _res, buffer) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.toLowerCase().includes('application/json') || buffer.length === 0) {
    return;
  }

  try {
    const raw = buffer.toString('utf8');
    scanJsonBody(raw);
  } catch (error) {
    if (AppError.isAppError(error)) {
      throw error;
    }
    logUnexpectedScannerError(error);
    throw new RequestBodySecurityError('scanner failure');
  }
}

export function rejectPollutedRequestBody(req, _res, next) {
  try {
    assertNoPollutingKeys(req.body);
    next();
  } catch (error) {
    if (AppError.isAppError(error)) {
      next(error);
      return;
    }
    logUnexpectedScannerError(error);
    next(new RequestBodySecurityError('pollution check failure'));
  }
}

export function rejectPollutedRequestQuery(req, _res, next) {
  try {
    const qIdx = req.url ? req.url.indexOf('?') : -1;
    const rawQuery = qIdx === -1 ? null : req.url.slice(qIdx + 1);
    scanQuery(rawQuery, req.query);
    next();
  } catch (error) {
    if (AppError.isAppError(error)) {
      next(error);
      return;
    }
    logUnexpectedScannerError(error);
    next(new RequestBodySecurityError('query pollution check failure'));
  }
}

export function verifyUrlEncodedBody(req, _res, buffer) {
  const contentType = req.headers['content-type'] || '';
  if (
    !contentType.toLowerCase().startsWith('application/x-www-form-urlencoded') ||
    buffer.length === 0
  ) {
    return;
  }

  try {
    detectDuplicateUrlEncodedKeys(buffer.toString('utf8'));
  } catch (error) {
    if (AppError.isAppError(error)) {
      throw error;
    }
    logUnexpectedScannerError(error);
    throw new RequestBodySecurityError('scanner failure');
  }
}

/**
 * Mounted right after the body parsers (Equoria-xyjb2). The JSON parser's own error carries its
 * own words and stack; the handlers and logs after this see the authored refusal instead.
 */
export function replaceBodyParseError(err, _req, _res, next) {
  next(err.type === 'entity.parse.failed' ? new RequestBodySecurityError('malformed JSON') : err);
}

export function requestBodySecurityErrorHandler(err, req, res, next) {
  if (!RequestBodySecurityError.isRequestBodySecurityError(err)) {
    return next(err);
  }

  logger.warn('[RequestBodySecurity] Rejected malicious request body', {
    url: sanitizeForLog(maskSensitiveQueryInUrl(req.originalUrl), 2048),
    method: sanitizeForLog(req.method, 32),
    ip: sanitizeForLog(req.ip, 128),
    message: sanitizeForLog(err.message, 256),
  });

  return res.status(400).json({
    success: false,
    message: err.message,
  });
}
