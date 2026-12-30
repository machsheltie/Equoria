/**
 * Every order in which two or three overlapping reads of one horse can be sent, renewed and
 * answered, with a sale or a purchase at every point between them (Equoria-sf5jw).
 *
 * The rule: of the reads answered so far with the horse or a 404, the one SENT last decides.
 * A 404 that decides takes the horse off the page at once, whichever read it answers. Only
 * the answer of the read the page waits for puts anything on it, and then what decides.
 *
 * Every order is a horse of its own, and a page full of them takes its steps together, so
 * thousands run in seconds. The real hook, API client and query client; only the browser's
 * `fetch` is answered here.
 */
import { act, render, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppQueryClient } from '@/lib/queryClient';
import { useHorse } from '../useHorses';

type Answer = 'good' | 'gone' | 'fails';
/** `at` is the attempt that is answered: attempts are counted as they are sent, from 1. */
type Step = { does: 'send' } | { does: 'expire' | 'answer'; at: number };
type Play = { steps: Step[]; answers: Answer[]; screens: string[]; sent: number[] };

const held = 'Read 0';
const nothing = 'nothing';
/** React Query looks through every horse to find one, so a page holds only so many. */
const atOnce = 200;

/** Every order of sending `reads` reads and answering each, at once or after one renewal. */
function everyOrder(reads: number): Step[][] {
  const orders: Step[][] = [];
  const go = (steps: Step[], toSend: number, sent: number, out: number[], fresh: number[]) => {
    if (toSend === 0 && out.length === 0) orders.push(steps);
    const next = sent + 1;
    if (toSend > 0) {
      go([...steps, { does: 'send' }], toSend - 1, next, [...out, next], [...fresh, next]);
    }
    for (const at of out) {
      const others = out.filter((one) => one !== at);
      go([...steps, { does: 'answer', at }], toSend, sent, others, fresh);
      if (fresh.includes(at)) {
        go([...steps, { does: 'expire', at }], toSend, next, [...others, next], fresh);
      }
    }
  };
  go([], reads, 0, [], []);
  return orders;
}

/** What the page shows after each step by the rule, or null when it could not go that way. */
function play(steps: Step[], answers: Answer[]): Play | null {
  const screens: string[] = [];
  const sentAfter: number[] = [];
  let shown = held;
  let sent = 0;
  let decides = 0;
  let waitsFor = 0;
  for (const step of steps) {
    if (step.does === 'send') {
      // With nothing held React Query joins the read under way instead of sending another.
      if (shown === nothing && waitsFor) return null;
      waitsFor = sent += 1;
    } else if (step.does === 'expire') {
      sent += 1;
      if (waitsFor === step.at) waitsFor = sent;
    } else {
      if (answers[step.at - 1] !== 'fails') {
        decides = Math.max(decides, step.at);
        if (answers[decides - 1] === 'gone') shown = nothing;
        else if (waitsFor === step.at) shown = `Read ${decides}`;
      }
      if (waitsFor === step.at) waitsFor = 0;
    }
    screens.push(shown);
    sentAfter.push(sent);
  }
  return { steps, answers, screens, sent: sentAfter };
}

const attemptsIn = (steps: Step[]) => steps.filter(({ does }) => does !== 'answer').length;

/** One answer up to some attempt and the other from the next on, at every such point. */
const changesOnce = (before: Answer, after: Answer) => (attempts: number) =>
  Array.from({ length: attempts - 1 }, (_point, last) =>
    Array.from({ length: attempts }, (_attempt, at) => (at <= last ? before : after))
  );

/** Every mix of answers: sales, purchases, and reads that say nothing. */
const everyMix = (attempts: number): Answer[][] =>
  attempts === 0
    ? [[]]
    : everyMix(attempts - 1).flatMap((mix) =>
        (['good', 'gone', 'fails'] as const).map((answer) => [...mix, answer])
      );

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const answerOf = (answer: Answer, name: string) => {
  if (answer === 'good') return json(200, { success: true, data: { name } });
  return json(answer === 'gone' ? 404 : 500, { success: false, message: answer });
};

function Horse({ id }: { id: number }) {
  const { data } = useHorse(id);
  return <li>{data?.name ?? nothing}</li>;
}

/**
 * Lets every answer pass through the API client, the query client and the page. A timer takes
 * some 15 ms on Windows, so there are only two: React Query tells the page by one.
 */
const settles = () =>
  act(async () => {
    for (let turn = 0; turn < 5; turn += 1) await new Promise((done) => setImmediate(done));
    for (let turn = 0; turn < 2; turn += 1) await new Promise((done) => setTimeout(done, 0));
  });

const inWords = ({ steps, answers }: Play) =>
  steps
    .map((step) => {
      if (step.does === 'send') return 'send';
      return `${step.at} ${step.does === 'expire' ? 'expired' : answers[step.at - 1]}`;
    })
    .join(', ');

/** Plays all of them at once, a horse each, and says where the page differed from the rule. */
async function differences(plays: Play[]) {
  const reads = plays.map((): ((_response: Response) => void)[] => []);
  vi.stubGlobal('fetch', (url: RequestInfo | URL) => {
    if (String(url).includes('refresh-token')) {
      return Promise.resolve(json(200, { success: true }));
    }
    const id = Number(/\/horses\/(\d+)\?/.exec(String(url))?.[1]);
    return new Promise<Response>((come) => reads[id - 1].push(come));
  });
  const client = createAppQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  const { container, unmount } = render(
    <QueryClientProvider client={client}>
      {plays.map((_play, index) => (
        <Horse key={index} id={index + 1} />
      ))}
    </QueryClientProvider>
  );
  const screens = () => Array.from(container.children, (horse) => horse.textContent);
  await waitFor(() => expect(reads.every((sent) => sent.length === 1)).toBe(true));
  reads.forEach(([come]) => come(answerOf('good', held)));
  await waitFor(() => expect(screens().every((screen) => screen === held)).toBe(true));

  const wrong = new Map<number, string>();
  const longest = Math.max(...plays.map(({ steps }) => steps.length));
  for (let turn = 0; turn < longest; turn += 1) {
    const sends = new Set<unknown>();
    plays.forEach(({ steps, answers }, index) => {
      const step = steps[turn];
      if (step?.does === 'send') sends.add(index + 1);
      else if (step?.does === 'expire') reads[index][step.at]?.(json(401, { success: false }));
      else if (step) reads[index][step.at]?.(answerOf(answers[step.at - 1], `Read ${step.at}`));
    });
    act(() => void client.refetchQueries({ predicate: ({ queryKey }) => sends.has(queryKey[1]) }));
    await settles();
    const now = screens();
    plays.forEach((one, index) => {
      if (turn >= one.steps.length || wrong.has(index)) return;
      const saw = `${now[index]}, ${reads[index].length - 1} sent`;
      const rule = `${one.screens[turn]}, ${one.sent[turn]} sent`;
      if (saw === rule) return;
      wrong.set(index, `${inWords(one)}: after step ${turn + 1} ${saw}; the rule: ${rule}`);
    });
  }
  unmount();
  client.clear();
  return [...wrong.values()];
}

describe('every order of overlapping reads', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    { what: 'two reads, every mix of answers', reads: 2, mixes: everyMix, count: 1107 },
    { what: 'three reads, sold', reads: 3, mixes: changesOnce('good', 'gone'), count: 2759 },
    { what: 'three reads, bought', reads: 3, mixes: changesOnce('gone', 'good'), count: 2507 },
  ])('the read sent last decides: $what', async ({ reads, mixes, count }) => {
    const plays = everyOrder(reads).flatMap((steps) =>
      mixes(attemptsIn(steps)).flatMap((answers) => play(steps, answers) ?? [])
    );
    const wrong: string[] = [];
    for (let from = 0; from < plays.length; from += atOnce) {
      wrong.push(...(await differences(plays.slice(from, from + atOnce))));
    }
    expect({ wrong: wrong.length, first: wrong.slice(0, 5) }).toEqual({ wrong: 0, first: [] });
    expect(plays).toHaveLength(count);
  });
});
