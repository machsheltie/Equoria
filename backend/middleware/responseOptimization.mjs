/**
 * 🚀 Response Optimization Middleware
 *
 * Express middleware for optimizing API responses including:
 * - Automatic response compression
 * - ETag generation and validation
 * - Response size monitoring
 * - Field selection support
 * - Lazy loading integration
 * - Performance metrics collection
 *
 * Features:
 * - Intelligent compression based on content type and size
 * - Automatic ETag generation for cacheable responses
 * - Query parameter support for field selection (?fields=name,age)
 * - Response size tracking and optimization warnings
 * - Integration with existing ApiResponse class
 */

import {
  SerializationService,
  ResponseCacheService,
  getPerformanceMetrics,
} from '../services/apiResponseOptimizationService.mjs';
import logger from '../utils/logger.mjs';
import { maskSensitiveQueryInUrl } from './requestLogger.mjs';
import { recordRouteTiming, routeKeyFor } from '../utils/answerTimings.mjs';
// Equoria-tt62f.6: the health panel's cache counter, by path (a narrow entry that is
// not on the staff barrel; see the file's header).
import { recordCacheAnswer } from '../modules/staff/services/responsePerformanceMetrics.mjs';

/**
 * The field names in a query parameter. One sent more than once arrives as an array of texts and
 * counts as one list; anything else that is not a text (`?fields[a]=b`) names no fields.
 * @returns {string[] | null}
 */
function fieldNamesIn(parameter) {
  const texts = [parameter].flat().filter(text => typeof text === 'string' && text !== '');
  return texts.length > 0
    ? texts
        .join(',')
        .split(',')
        .map(name => name.trim())
    : null;
}

/**
 * Response optimization middleware
 */
export function responseOptimization(options = {}) {
  const {
    enableFieldSelection = true,
    enableETag = true,
    enableSizeMonitoring = true,
    maxResponseSize = 10 * 1024 * 1024, // 10MB
    warningSizeThreshold = 1024 * 1024, // 1MB
  } = options;

  return (req, res, next) => {
    const originalJson = res.json;
    const startTime = Date.now();

    res.json = function (data) {
      try {
        let optimizedData = data;
        const fields = enableFieldSelection ? fieldNamesIn(req.query.fields) : null;
        const excludeFields = enableFieldSelection ? fieldNamesIn(req.query.exclude) : null;

        // Apply field selection if requested
        if (fields) {
          if (data && data.data) {
            optimizedData = {
              ...data,
              data: SerializationService.selectFields(data.data, fields),
            };
          }
        }

        // Apply field exclusion if requested
        if (excludeFields) {
          if (data && data.data) {
            optimizedData = {
              ...data,
              data: SerializationService.excludeFields(data.data, excludeFields),
            };
          }
        }

        // Apply data compression optimizations
        if (req.query.compress !== 'false') {
          optimizedData = SerializationService.optimizeResponse(optimizedData, {
            compress: true,
          });
        }

        // Equoria-cmw85.28: HTTP caching is opt-in. A handler that serves
        // genuinely public reference data sets `res.locals.cacheable =
        // { maxAge, staleWhileRevalidate? }`; everything else without a
        // handler-set Cache-Control is answered no-store, so player state is
        // never stored by a browser, proxy or CDN.
        const cacheable = res.locals?.cacheable;
        if (cacheable && ResponseCacheService.shouldCache(req, res)) {
          const etag = enableETag ? ResponseCacheService.generateETag(optimizedData) : undefined;

          // Check if client has cached version
          if (etag && req.headers['if-none-match'] === etag) {
            return res.status(304).end();
          }

          ResponseCacheService.setCacheHeaders(res, {
            maxAge: cacheable.maxAge ?? 300,
            staleWhileRevalidate: cacheable.staleWhileRevalidate ?? 60,
            etag,
          });
          // Keyed per identity in any shared cache.
          res.vary('Authorization');
          res.vary('Cookie');
        } else if (!res.getHeader('Cache-Control')) {
          res.setHeader('Cache-Control', 'no-store');
        }

        // Monitor response size
        if (enableSizeMonitoring) {
          const responseSize = JSON.stringify(optimizedData).length;

          if (responseSize > maxResponseSize) {
            logger.error(
              `[ResponseOptimization] Response size exceeds limit: ${responseSize} bytes for ${req.method} ${req.path}`,
            );
            return res.status(413).json({
              success: false,
              message: 'Response payload too large',
              meta: { responseSize, maxSize: maxResponseSize },
            });
          }

          if (responseSize > warningSizeThreshold) {
            logger.warn(
              `[ResponseOptimization] Large response detected: ${responseSize} bytes for ${req.method} ${req.path}`,
            );
          }

          // Add response size to headers for debugging
          res.setHeader('X-Response-Size', responseSize);
        }

        // Add performance metrics to response headers
        const processingTime = Date.now() - startTime;
        res.setHeader('X-Processing-Time', `${processingTime}ms`);

        // Add optimization info to response
        if (req.query.debug === 'true') {
          optimizedData.meta = {
            ...optimizedData.meta,
            optimization: {
              processingTime: `${processingTime}ms`,
              fieldsSelected: !!fields,
              fieldsExcluded: !!excludeFields,
              compressed: req.query.compress !== 'false',
              cached: !!res.getHeader('ETag'),
            },
          };
        }

        return originalJson.call(this, optimizedData);
      } catch (error) {
        logger.error(`[ResponseOptimization] Error optimizing response: ${error.message}`);
        // The whole answer still goes out, so it needs the same default as above.
        if (!res.headersSent && !res.getHeader('Cache-Control')) {
          res.setHeader('Cache-Control', 'no-store');
        }
        return originalJson.call(this, data);
      }
    };

    next();
  };
}

/**
 * True for a text, or for one sent more than once. `?limit[a]=b` arrives as an object, which no
 * number can be read from; with a key such as `toString` the attempt even throws.
 */
const isTextParameter = value => [value].flat().every(text => typeof text === 'string');

/**
 * Pagination middleware for automatic pagination support. It runs before every route, so it
 * also refuses a page, limit or offset that is no text, for all lists (Equoria-71g96).
 */
export function paginationMiddleware(options = {}) {
  const { defaultLimit = 20, maxLimit = 100, enableCursor = true } = options;

  return (req, res, next) => {
    for (const name of ['page', 'limit', 'offset']) {
      if (req.query[name] !== undefined && !isTextParameter(req.query[name])) {
        return res.status(400).json({
          success: false,
          message: `${name[0].toUpperCase()}${name.slice(1)} must be a number`,
        });
      }
    }

    // Parse pagination parameters
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || defaultLimit, maxLimit);
    const { cursor } = req.query;
    const orderBy = req.query.orderBy || 'id';
    const orderDirection = req.query.orderDirection || 'asc';

    // Validate parameters
    if (page < 1) {
      return res.status(400).json({
        success: false,
        message: 'Page must be a positive integer',
      });
    }

    if (limit < 1) {
      return res.status(400).json({
        success: false,
        message: 'Limit must be a positive integer',
      });
    }

    // Add pagination info to request
    req.pagination = {
      page,
      limit,
      cursor,
      orderBy,
      orderDirection,
      offset: (page - 1) * limit,
      useCursor: enableCursor && !!cursor,
    };

    next();
  };
}

/**
 * Lazy loading middleware for related data
 */
export function lazyLoadingMiddleware(options = {}) {
  const { enableLazyLoading = true, defaultIncludes = [] } = options;

  return (req, res, next) => {
    if (!enableLazyLoading) {
      return next();
    }

    // Parse include parameters
    const includes = req.query.include
      ? req.query.include.split(',').map(i => i.trim())
      : defaultIncludes;
    const excludeIncludes = req.query.excludeInclude
      ? req.query.excludeInclude.split(',').map(i => i.trim())
      : [];

    // Filter includes
    const filteredIncludes = includes.filter(include => !excludeIncludes.includes(include));

    req.lazyLoading = {
      includes: filteredIncludes,
      excludes: excludeIncludes,
      enabled: true,
    };

    next();
  };
}

/**
 * Response compression middleware wrapper
 */
export function compressionMiddleware(options = {}) {
  const { _threshold = 1024, _level = 6, enableBrotli = true } = options;

  return (req, res, next) => {
    // Set compression preferences
    const acceptEncoding = req.headers['accept-encoding'] || '';

    if (enableBrotli && acceptEncoding.includes('br')) {
      res.setHeader('Content-Encoding', 'br');
    } else if (acceptEncoding.includes('gzip')) {
      res.setHeader('Content-Encoding', 'gzip');
    }

    next();
  };
}

/**
 * Performance monitoring middleware
 */
export function performanceMonitoring(options = {}) {
  const {
    enableMetrics = true,
    logSlowRequests = true,
    slowRequestThreshold = 1000, // 1 second
  } = options;

  return (req, res, next) => {
    if (!enableMetrics) {
      return next();
    }

    const startTime = Date.now();
    const originalEnd = res.end;

    res.end = function (...args) {
      // Only wrap header-setting in try-catch; originalEnd is called unconditionally
      // so the response is ALWAYS sent even if header-setting fails.
      try {
        const endTime = Date.now();
        const duration = endTime - startTime;
        // Equoria-brh8c: per-route answer times for the owner's server speed panel.
        recordRouteTiming(routeKeyFor(req), duration, slowRequestThreshold);
        // Equoria-tt62f.6: the same finished requests, counted for "answered from the
        // cache": a 304 means the player's browser already held the answer.
        recordCacheAnswer(res.statusCode === 304);

        if (logSlowRequests && duration > slowRequestThreshold) {
          logger.warn(
            `[Performance] Slow request detected: ${req.method} ${maskSensitiveQueryInUrl(req.path)} took ${duration}ms`,
          );
        }

        if (!res.headersSent) {
          res.setHeader('X-Response-Time', `${duration}ms`);
          res.setHeader('X-Timestamp', new Date().toISOString());
        }
      } catch {
        // Header-setting failed — proceed to send response anyway
      }
      return originalEnd.apply(this, args);
    };

    next();
  };
}

/**
 * Get optimization metrics endpoint
 */
export function getOptimizationMetrics(req, res) {
  try {
    const metrics = getPerformanceMetrics();

    res.json({
      success: true,
      message: 'API optimization metrics retrieved',
      data: {
        performance: metrics,
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        memoryUsage: process.memoryUsage(),
      },
    });
  } catch (error) {
    logger.error(`[OptimizationMetrics] Error retrieving metrics: ${error.message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve optimization metrics',
      error: error.message,
    });
  }
}

export default {
  responseOptimization,
  paginationMiddleware,
  lazyLoadingMiddleware,
  compressionMiddleware,
  performanceMonitoring,
  getOptimizationMetrics,
};
