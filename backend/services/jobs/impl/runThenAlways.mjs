/**
 * Run a job's main step, then a step that follows however the first one ended (Equoria-hacwv).
 *
 * A `finally` block loses the first error when the second step also throws. Here one failure is
 * thrown as it is, and two are thrown together, both named in the message the scheduler records.
 *
 * @template T
 * @param {() => Promise<T>} main
 * @param {() => Promise<unknown>} after runs even when `main` fails
 * @returns {Promise<T>} what `main` returned
 */
export async function runThenAlways(main, after) {
  const errors = [];
  let result;
  for (const step of [async () => (result = await main()), after]) {
    try {
      await step();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length > 1) {
    throw new AggregateError(errors, errors.map(error => error.message).join('; '));
  }
  if (errors.length === 1) {
    throw errors[0];
  }
  return result;
}
