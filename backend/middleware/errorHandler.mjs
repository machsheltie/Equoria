import logger from '../utils/logger.mjs';
import { AppError } from '../errors/index.mjs';
import { resolveExposeErrorStack } from '../utils/errorStackPolicy.mjs';
import { originNotAllowedCode, originNotAllowedMessage } from '../config/corsPolicy.mjs';
import { maskEmailsInText } from '../utils/emailIdentityPolicy.mjs';
import { maskSensitiveQueryInUrl } from './requestLogger.mjs';

/**
 * Global Error Handler Middleware
 * Handles all errors in a consistent manner with proper logging
 */
const errorHandler = (err, req, res, next) => {
  // Equoria-5vyuh: a Prisma error can echo its query arguments and a URL can
  // carry a query string, so every logged email address is masked.
  const loggedMessage = maskEmailsInText(err.message);
  const loggedStack = maskEmailsInText(err.stack);
  const loggedUrl = maskSensitiveQueryInUrl(req?.originalUrl);

  // Defensive checks for response object
  if (!res || typeof res.status !== 'function') {
    logger.error('Error Handler: Invalid response object', {
      error: loggedMessage,
      stack: loggedStack,
      url: loggedUrl,
      method: req?.method,
    });
    return next(err); // Pass to Express default handler
  }

  // Check if response already sent
  if (res.headersSent) {
    logger.error('Error Handler: Headers already sent', {
      error: loggedMessage,
      url: loggedUrl,
      method: req?.method,
    });
    return next(err); // Pass to Express default handler
  }
  // A disallowed CORS origin is a refusal, not a server fault (Equoria-vsgi5).
  // corsPolicy already logged the blocked origin at warn level.
  if (err.code === originNotAllowedCode) {
    return res.status(403).json({
      success: false,
      message: originNotAllowedMessage,
      code: originNotAllowedCode,
    });
  }

  // Log error details
  logger.error(`Error ${loggedMessage}`, {
    error: loggedMessage,
    stack: loggedStack,
    url: loggedUrl,
    method: req?.method,
    ip: req?.ip,
    userAgent: req?.get('User-Agent'),
  });

  // If it's already our custom error class (AppError or subclass), use it directly
  let error = err;

  // Only process/transform if it's NOT already an AppError instance.
  // Symbol-marker check survives module-cache duplication
  // (jest.unstable_mockModule etc.); see errors/AppError.mjs comment.
  if (!AppError.isAppError(err)) {
    error = { ...err };
    error.message = err.message;

    // Mongoose bad ObjectId
    if (err.name === 'CastError') {
      const message = 'Resource not found';
      error = new AppError(message, 404);
    }

    // Mongoose duplicate key
    if (err.code === 11000) {
      const message = 'Duplicate field value entered';
      error = new AppError(message, 400);
    }

    // Mongoose validation error (check for errors property to distinguish from our ValidationError)
    if (err.name === 'ValidationError' && err.errors) {
      const message = Object.values(err.errors).map(val => val.message);
      error = new AppError(message, 400);
    }
  }

  // Prisma errors
  if (err.code === 'P2002') {
    const message = 'Duplicate field value entered';
    error = new AppError(message, 400);
  }

  if (err.code === 'P2025') {
    const message = 'Record not found';
    error = new AppError(message, 404);
  }

  // Equoria-rit5r: body parsers refuse compressed bodies (inflate:false) with encoding.unsupported.
  if (err.type === 'encoding.unsupported') {
    error = new AppError('Compressed request bodies are not accepted', 415);
  }

  // Equoria-e31ko.1: a body over a parser's limit (the route-scoped 2 KB avatar cap, or the global
  // 10 MB one) already carries status 413; this gives it a plain message the player can act on.
  if (err.type === 'entity.too.large') {
    error = new AppError('That request is too large', 413);
  }

  // Send error response
  try {
    const statusCode = error.statusCode || 500;
    // Equoria-ot1mo: a 5xx message is only sent to the client when it is a
    // curated operational AppError. Anything else (raw driver/ORM errors,
    // DatabaseError wrapping driver text, non-operational AppErrors) answers
    // with a generic message; the detail is in the logger.error call above.
    // Owner ruling 2026-10-22: development keeps the raw message.
    const isCuratedMessage = AppError.isAppError(error) && error.isOperational === true;
    const showRawMessage = process.env.NODE_ENV === 'development';
    const errorMessage =
      statusCode >= 500 && !isCuratedMessage && !showRawMessage
        ? 'Internal Server Error'
        : error.message || 'Server Error';
    // Equoria-x928y: stack exposure is an explicit boundary flag (mirrors
    // EXPOSE_VALIDATION_DETAILS). Default unchanged (dev-only); EXPOSE_ERROR_STACK
    // = 'true'/'false' lets an operator force it on for a non-dev debug session
    // or off in dev, no code change. Deployable envs stay CLOSED by default.
    const exposeStack = resolveExposeErrorStack({
      nodeEnv: process.env.NODE_ENV,
      exposeErrorStackEnv: process.env.EXPOSE_ERROR_STACK,
    });
    res.status(statusCode).json({
      success: false,
      message: errorMessage,
      ...(exposeStack && { stack: err.stack }),
    });
  } catch (responseError) {
    logger.error('Error Handler: Failed to send response', {
      originalError: loggedMessage,
      responseError: responseError.message,
    });
    next(err);
  }
};

export default errorHandler;
