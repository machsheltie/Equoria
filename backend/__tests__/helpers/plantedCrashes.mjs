/**
 * How a test makes a real server process crash or stop, and what the crash line has to say
 * (Equoria-tl359). For serverStop.integration.test.mjs.
 */

import { expect } from '@jest/globals';
import { once } from 'node:events';

const loggerUrl = new URL('../../utils/logger.mjs', import.meta.url).href;

/**
 * In the child: a message names a stop signal to raise, a way to crash or a value to reject with,
 * asks for a count, or makes every log line throw.
 */
export const obey = `import { ServerResponse } from 'node:http';
import { queryObjects } from 'node:v8';
const noWords = { get() { throw new Error('no words'); } };
const revoked = () => { const { proxy, revoke } = Proxy.revocable({}, {}); revoke(); return proxy; };
const link = at => new Error('link ' + at + ';', at < 9 ? { cause: link(at + 1) } : {});
const values = {
  'caused': () => new Error('planted crash', { cause: new Error('planted cause', { cause: 'planted text' }) }),
  'cause unreadable': () => Object.defineProperty(new Error('planted crash'), 'cause', noWords),
  'cause revoked': () => new Error('planted crash', { cause: revoked() }),
  'cause cyclic': () => { const error = new Error('planted crash'); error.cause = new Error('planted cause', { cause: error }); return error; },
  'cause deep': () => link(0),
  'coded': () => Object.assign(new Error('planted crash', { cause: Object.assign(new Error('planted cause'), { code: 42 }) }), { code: 'P2002' }),
  'long code': () => Object.assign(new Error('planted crash'), { code: 'c'.repeat(5000) }),
  'stack unreadable': () => Object.defineProperty(new Error('planted crash'), 'stack', noWords),
  'stack no text': () => Object.assign(new Error('planted crash'), { stack: {} }),
  'long message': () => new Error('planted crash' + 'm'.repeat(5000)),
  'long stack': () => Object.assign(new Error('planted crash'), { stack: 'Error: planted crash\\n    at ' + 's'.repeat(5000) }),
  'long text': () => 't'.repeat(5000),
  'long object message': () => ({ message: 'o'.repeat(5000) }),
  'symbol': () => Symbol('planted crash'),
  'null': () => null,
  'no message': () => ({ password: 'planted field' }),
};
process.on('message', message => {
  if (message === 'count answers') process.send(queryObjects(ServerResponse, { format: 'count' }));
  else if (message === 'throw') setImmediate(() => { throw new Error('planted crash'); });
  else if (message === 'reject') Promise.reject(new Error('planted crash'));
  else if (message === 'reject text') Promise.reject('planted crash');
  else if (message === 'reject marked') Promise.reject(Object.assign(new Error('planted crash'), { exception: true }));
  else if (message === 'reject fields') Promise.reject({ message: 'planted crash', password: 'planted field' });
  else if (message === 'throw uninspectable') setImmediate(() => { throw { message: 'planted crash', [Symbol.for('nodejs.util.inspect.custom')]() { throw new Error('no words'); } }; });
  else if (message === 'throw unreadable') setImmediate(() => { throw Object.defineProperty(new Error('planted crash'), 'stack', { get() { throw new Error('no words'); } }); });
  else if (Object.hasOwn(values, message)) Promise.reject(values[message]());
  else if (message === 'break the log') import('${loggerUrl}').then(({ default: logger }) => {
    for (const level of ['error', 'warn', 'info', 'debug']) logger[level] = () => { throw new Error('the log is broken'); };
    process.send('the log is broken');
  });
  else process.emit(message, message);
});`;

export const stopsStarted = server =>
  server.output().split('Starting graceful shutdown').length - 1;

/** The log's error lines that name the planted crash. */
export const crashLines = server =>
  server
    .output()
    .split('\n')
    .filter(line => / error: .*planted crash/.test(line));

/** One line, and it is server.mjs's own. */
export const expectLoggedOnce = server =>
  expect(crashLines(server)).toEqual([
    expect.stringMatching(/ error: (Uncaught Exception|Unhandled Rejection at):/),
  ]);

export const crashes = [
  ['an uncaught exception', 'throw'],
  ['an unhandled rejection', 'reject'],
  ['a rejection whose reason is no Error', 'reject text'],
];

/** What is logged, the value rejected with, the texts of its line, the first at its start, and none of these. */
export const crashTexts = [
  [
    'the causes of an error',
    'caused',
    [
      'Error: planted crash\n    at ',
      'Caused by: Error: planted cause\n    at ',
      'Caused by: string: planted text',
    ],
    [],
  ],
  [
    'an error whose cause cannot be read',
    'cause unreadable',
    ['Error: planted crash\n    at ', 'Caused by: (it could not be put into words)'],
    [],
  ],
  [
    'an error whose cause cannot be described',
    'cause revoked',
    ['Error: planted crash\n    at ', 'Caused by: (it could not be put into words)'],
    [],
  ],
  [
    'an error that is the cause of its own cause',
    'cause cyclic',
    ['Error: planted crash\n    at ', 'Caused by: Error: planted cause'],
    ['Caused by: Error: planted crash'],
  ],
  [
    'only the first three of many causes',
    'cause deep',
    ['Error: link 0;', 'Caused by: Error: link 3;'],
    ['link 4;'],
  ],
  [
    'the codes of an error and its cause',
    'coded',
    [
      'Error: planted crash (code P2002)\n    at ',
      'Caused by: Error: planted cause (code 42)\n    at ',
    ],
    [],
  ],
  ['no code that is long', 'long code', ['Error: planted crash\n    at '], ['ccc']],
  [
    'the message of an error whose stack cannot be read',
    'stack unreadable',
    ['(it could not be put into words) planted crash'],
    [],
  ],
  [
    'the message of an error whose stack is no text',
    'stack no text',
    ['(it could not be put into words) planted crash'],
    ['[object Object]'],
  ],
  [
    'the stack behind a long message, which is cut',
    'long message',
    ['Error: planted crashmmm', 'm\n    at '],
    ['m'.repeat(1001)],
  ],
  [
    'a long stack, which is cut',
    'long stack',
    ['Error: planted crash\n    at sss'],
    ['s'.repeat(3001)],
  ],
  ['a long text, which is cut', 'long text', ['string: ttt'], ['t'.repeat(501)]],
  [
    'the long message of an object, which is cut',
    'long object message',
    ['object: ooo'],
    ['o'.repeat(501)],
  ],
  ['a symbol', 'symbol', ['symbol: Symbol(planted crash)'], []],
  ['null', 'null', ['object: null'], []],
  ['an object without a message', 'no message', ['object: (no message)'], ['planted field']],
];

/** From now on every log line of this server throws. */
export async function breakTheLog(server) {
  const broken = once(server.child, 'message');
  server.tell('break the log');
  await broken;
}

/** Its one crash line starts with the first of these texts and has the others, and none of `absent`. */
export function expectCrashText(server, [first, ...others], absent) {
  expect(server.output().split(`error: Unhandled Rejection at: ${first}`)).toHaveLength(2);
  for (const text of others) {
    expect(server.output()).toContain(text);
  }
  for (const text of absent) {
    expect(server.output()).not.toContain(text);
  }
  expect(stopsStarted(server)).toBe(1);
}
