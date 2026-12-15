import { RequestBodySecurityError } from './errors.mjs';
import { sanitizeForLog } from './logging.mjs';
import { maxDepth } from './limits.mjs';

const isTestEnvironment = String(process.env.NODE_ENV ?? '').toLowerCase() === 'test';

class JsonScanner {
  constructor(source) {
    this.source = source;
    this.index = 0;
  }

  scan() {
    this.skipWhitespace();
    this.scanValue(0);
    this.skipWhitespace();
  }

  scanValue(depth) {
    if (depth > maxDepth) {
      throw new RequestBodySecurityError('nesting too deep');
    }

    this.skipWhitespace();
    const char = this.source[this.index];

    if (char === '{') {
      this.scanObject(depth + 1);
      return;
    }

    if (char === '[') {
      this.scanArray(depth + 1);
      return;
    }

    if (char === '"') {
      this.scanString();
      return;
    }

    if (char === '-' || this.isDigit(char)) {
      this.scanNumber();
      return;
    }

    if (this.source.startsWith('true', this.index)) {
      this.index += 4;
      return;
    }

    if (this.source.startsWith('false', this.index)) {
      this.index += 5;
      return;
    }

    if (this.source.startsWith('null', this.index)) {
      this.index += 4;
    }
  }

  scanObject(depth) {
    const keys = new Set();
    this.index += 1;
    this.skipWhitespace();

    if (this.source[this.index] === '}') {
      this.index += 1;
      return;
    }

    while (this.index < this.source.length) {
      this.skipWhitespace();
      const key = this.scanString();

      if (keys.has(key)) {
        throw new RequestBodySecurityError(`duplicate JSON key "${sanitizeForLog(key, 64)}"`);
      }
      keys.add(key);

      this.skipWhitespace();
      if (this.source[this.index] !== ':') {
        return;
      }

      this.index += 1;
      this.scanValue(depth);
      this.skipWhitespace();

      if (this.source[this.index] === ',') {
        this.index += 1;
        continue;
      }

      if (this.source[this.index] === '}') {
        this.index += 1;
        return;
      }

      return;
    }
  }

  scanArray(depth) {
    if (depth > maxDepth) {
      throw new RequestBodySecurityError('nesting too deep');
    }
    this.index += 1;
    this.skipWhitespace();

    if (this.source[this.index] === ']') {
      this.index += 1;
      return;
    }

    while (this.index < this.source.length) {
      this.scanValue(depth);
      this.skipWhitespace();

      if (this.source[this.index] === ',') {
        this.index += 1;
        continue;
      }

      if (this.source[this.index] === ']') {
        this.index += 1;
        return;
      }

      return;
    }
  }

  scanString() {
    const startIdx = this.index;
    this.index += 1;

    while (this.index < this.source.length) {
      const char = this.source[this.index];

      if (char === '\\') {
        this.index += 2;
        continue;
      }

      if (char === '"') {
        this.index += 1;
        const raw = this.source.slice(startIdx, this.index);
        try {
          return JSON.parse(raw);
        } catch {
          return raw.slice(1, -1);
        }
      }

      this.index += 1;
    }

    throw new RequestBodySecurityError('malformed JSON');
  }

  scanNumber() {
    if (this.source[this.index] === '-') {
      this.index += 1;
    }

    while (this.isDigit(this.source[this.index])) {
      this.index += 1;
    }

    if (this.source[this.index] === '.') {
      this.index += 1;
      while (this.isDigit(this.source[this.index])) {
        this.index += 1;
      }
    }

    if (this.source[this.index] === 'e' || this.source[this.index] === 'E') {
      this.index += 1;
      if (this.source[this.index] === '+' || this.source[this.index] === '-') {
        this.index += 1;
      }
      while (this.isDigit(this.source[this.index])) {
        this.index += 1;
      }
    }
  }

  skipWhitespace() {
    while (/\s/.test(this.source[this.index] || '')) {
      this.index += 1;
    }
  }

  isDigit(char) {
    return char >= '0' && char <= '9';
  }
}

export function scanJsonBody(source) {
  new JsonScanner(source).scan();
}

// Keep the mutable class reachable only through the existing test-only facade
// seam. Production imports receive no constructor to mutate; the production
// scanner path above always closes over this private implementation.
export function getJsonScannerForTests() {
  return isTestEnvironment ? JsonScanner : undefined;
}
