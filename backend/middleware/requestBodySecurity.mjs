import {
  requestBodySecurityErrorMarker,
  RequestBodySecurityError,
  errorMessagePrefix,
} from './requestBodySecurity/errors.mjs';
import { sanitizeForLog, unexpectedScannerLogPrefix } from './requestBodySecurity/logging.mjs';
import { defaultMaxDepth, maxAllowedOverride } from './requestBodySecurity/limits.mjs';
import {
  verifyJsonBody,
  rejectPollutedRequestBody,
  rejectPollutedRequestQuery,
  verifyUrlEncodedBody,
  requestBodySecurityErrorHandler,
  replaceBodyParseError,
} from './requestBodySecurity/wiring.mjs';
import { getJsonScannerForTests } from './requestBodySecurity/jsonScanner.mjs';
import { assertNoPollutingKeys } from './requestBodySecurity/walker.mjs';

export {
  requestBodySecurityErrorMarker,
  RequestBodySecurityError,
  errorMessagePrefix,
  sanitizeForLog,
  unexpectedScannerLogPrefix,
  defaultMaxDepth,
  maxAllowedOverride,
  verifyJsonBody,
  rejectPollutedRequestBody,
  rejectPollutedRequestQuery,
  verifyUrlEncodedBody,
  requestBodySecurityErrorHandler,
  replaceBodyParseError,
};

export const __TESTING_ONLY_JsonScanner =
  String(process.env.NODE_ENV ?? '').toLowerCase() === 'test'
    ? getJsonScannerForTests()
    : undefined;

export const __TESTING_ONLY_assertNoPollutingKeys =
  String(process.env.NODE_ENV ?? '').toLowerCase() === 'test' ? assertNoPollutingKeys : undefined;
