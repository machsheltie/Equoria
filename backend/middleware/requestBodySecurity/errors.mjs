import { AppError } from '../../errors/index.mjs';

export const requestBodySecurityErrorMarker = Symbol.for('Equoria.RequestBodySecurityError');
export const errorMessagePrefix = 'Invalid request body:';

export class RequestBodySecurityError extends AppError {
  constructor(messageBody) {
    super(`${errorMessagePrefix} ${messageBody}`, 400);
    this[requestBodySecurityErrorMarker] = true;
  }

  static isRequestBodySecurityError(value) {
    return (
      value !== null && typeof value === 'object' && value[requestBodySecurityErrorMarker] === true
    );
  }
}
