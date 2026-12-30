/**
 * Equoria-8czo4: what the server answered to a change stays in the profile cache, whatever
 * a profile read from before the change does. Real React Query client, no network.
 */

import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { onlineManager, QueryClient, QueryObserver } from '@tanstack/react-query';
import type { User } from '@/hooks/useAuth';
import { longestWaitMs, noAnswer } from '@/lib/http/answerInTime';
import { askWhetherThere, commitProfile, dropProfileReads } from '../profileCache';

type Profile = { user: User };

const profileKey = ['profile'];
const atStep = (onboardingStep: number): Profile => ({
  user: { id: 'u7', username: 'NewRider', email: 'new@equoria.local', money: 1000, onboardingStep },
});

describe('the profile cache after a change (Equoria-8czo4)', () => {
  let client: QueryClient;
  /** One entry for each read asked for; the test answers them. */
  let reads: Array<(profile: Profile) => void>;
  let stopWatching: () => void;

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    reads = [];
    client.setQueryData(profileKey, atStep(0));
    const observer = new QueryObserver<Profile>(client, {
      queryKey: profileKey,
      queryFn: () => new Promise<Profile>((resolve) => reads.push(resolve)),
      staleTime: Infinity,
    });
    stopWatching = observer.subscribe(() => {});
  });

  afterEach(() => {
    stopWatching();
    client.clear();
  });

  const cachedUser = () => client.getQueryData<Profile>(profileKey)?.user;
  const cachedStep = () => cachedUser()?.onboardingStep;
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

  it('merges the change and asks nothing when no read is under way', async () => {
    expect(await commitProfile(client, { onboardingStep: 1 })).toBe(true);
    expect(cachedUser()).toEqual(atStep(1).user);
    expect(reads).toHaveLength(0);
  });

  it('ignores a read from before the change and asks once more in its place', async () => {
    void client.invalidateQueries({ queryKey: profileKey });
    expect(reads).toHaveLength(1);
    await commitProfile(client, { onboardingStep: 1 });

    reads[0](atStep(0));
    await settle();
    expect(cachedStep()).toBe(1);

    expect(reads).toHaveLength(2);
    reads[1](atStep(2));
    await settle();
    expect(cachedStep()).toBe(2);
  });

  // The answer is in, but React Query has not put it in the cache yet: too late to cancel.
  it.each([0, 1, 2, 3, 4, 5, 6])(
    'wins over a read answered %i turns before the change is written',
    async (turns) => {
      void client.invalidateQueries({ queryKey: profileKey });
      reads[0](atStep(0));
      for (let turn = 0; turn < turns; turn += 1) await Promise.resolve();

      const seen: Array<number | undefined> = [];
      const unsubscribe = client.getQueryCache().subscribe(() => seen.push(cachedStep()));
      await commitProfile(client, { onboardingStep: 1 });
      await settle();
      unsubscribe();

      expect(cachedStep()).toBe(1);
      expect(seen.slice(seen.indexOf(1))).not.toContain(0);
    }
  );

  it('wins over a read started while the first one is being cancelled', async () => {
    void client.invalidateQueries({ queryKey: profileKey });
    const committed = commitProfile(client, { onboardingStep: 1 });
    void client.refetchQueries({ queryKey: profileKey });
    expect(reads).toHaveLength(2);
    await committed;

    reads[0](atStep(0));
    reads[1](atStep(0));
    await settle();
    expect(cachedStep()).toBe(1);
  });

  // Asked for after the cancel began, and answered before or just after the write.
  it.each([0, 1, 2, 3, 4, 5, 6])(
    'wins over a read started during the cancel and answered %i turns later',
    async (turns) => {
      void client.invalidateQueries({ queryKey: profileKey });
      const committed = commitProfile(client, { onboardingStep: 1 });
      void client.refetchQueries({ queryKey: profileKey });
      for (let turn = 0; turn < turns; turn += 1) await Promise.resolve();
      reads[1](atStep(0));

      await committed;
      await settle();
      expect(cachedStep()).toBe(1);
    }
  );

  it('writes nothing for a player who is gone, but reads the profile again', async () => {
    void client.invalidateQueries({ queryKey: profileKey });
    expect(await commitProfile(client, { onboardingStep: 1 }, () => false)).toBe(false);
    expect(cachedStep()).toBe(0);
    expect(reads).toHaveLength(2);
  });

  it('says whether a read was dropped', async () => {
    expect(await dropProfileReads(client)).toBe(false);
    void client.invalidateQueries({ queryKey: profileKey });
    expect(await dropProfileReads(client)).toBe(true);
    expect(client.isFetching({ queryKey: profileKey })).toBe(0);
  });

  it('a press does not wait for ever on a connection that has gone silent (Equoria-gjkrh)', async () => {
    vi.useFakeTimers();
    try {
      const outcome = vi.fn();
      askWhetherThere(client, (user) => user.onboardingStep === 1).then(
        () => outcome('read'),
        outcome
      );
      await vi.advanceTimersByTimeAsync(longestWaitMs);
      expect(outcome).toHaveBeenCalledExactlyOnceWith(noAnswer);
    } finally {
      vi.useRealTimers();
    }
  });

  describe('a press that needs a fresh answer (Equoria-gjkrh)', () => {
    const hasBegun = (user: User) => user.onboardingStep === 1;
    const press = () => {
      const outcome = vi.fn();
      askWhetherThere(client, hasBegun).then(() => outcome('read'), outcome);
      return outcome;
    };

    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('asks anew after a silent one, though the first read never ends', async () => {
      const first = press();
      await vi.advanceTimersByTimeAsync(longestWaitMs);
      expect(first).toHaveBeenCalledExactlyOnceWith(noAnswer);

      const before = reads.length;
      const second = press();
      await vi.advanceTimersByTimeAsync(5);
      expect(reads).toHaveLength(before + 1);
      reads[before](atStep(1));
      await vi.advanceTimersByTimeAsync(5);
      expect(second).toHaveBeenCalledExactlyOnceWith('read');

      // The silent ones answer at last, with what was true when they were asked.
      reads.slice(0, before).forEach((answer) => answer(atStep(0)));
      await vi.advanceTimersByTimeAsync(5);
      expect(cachedStep()).toBe(1);
    });

    it('waits only seconds for a read that was already silent before the press', async () => {
      void client.invalidateQueries({ queryKey: profileKey });
      const outcome = press();
      await vi.advanceTimersByTimeAsync(5000);
      expect(reads).toHaveLength(2);
      reads[1](atStep(1));
      await vi.advanceTimersByTimeAsync(5);
      expect(outcome).toHaveBeenCalledExactlyOnceWith('read');
    });

    async function pageThatFallsSilent(known: Profile | undefined) {
      const page = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      if (known) page.setQueryData(profileKey, known);
      const observer = new QueryObserver<Profile>(page, {
        queryKey: profileKey,
        queryFn: () => new Promise<Profile>((resolve) => reads.push(resolve)),
        staleTime: Infinity,
      });
      onTestFinished(observer.subscribe(() => {}));
      onTestFinished(() => page.clear());
      askWhetherThere(page, hasBegun).catch(() => {});
      await vi.advanceTimersByTimeAsync(longestWaitMs - 1);
      const silent = reads.length;
      await vi.advanceTimersByTimeAsync(10);
      return { page, now: () => observer.getCurrentResult(), silent };
    }

    it('ends in silence: the rest of the page keeps its profile, to be read again', async () => {
      const { page, now, silent } = await pageThatFallsSilent(atStep(0));
      expect(now()).toMatchObject({ data: atStep(0), isFetching: false, isStale: true });
      expect(reads).toHaveLength(silent);

      void page.refetchQueries({ queryKey: profileKey, stale: true });
      expect(reads).toHaveLength(silent + 1);
      reads[silent](atStep(2));
      await vi.advanceTimersByTimeAsync(5);
      expect(now().data).toEqual(atStep(2));
    });

    it('ends in silence: a page that has no profile yet goes on waiting and gets one', async () => {
      const { now, silent } = await pageThatFallsSilent(undefined);
      expect(now()).toMatchObject({ data: undefined, isLoading: true });
      expect(reads).toHaveLength(silent + 1);
      reads[silent](atStep(2));
      await vi.advanceTimersByTimeAsync(5);
      expect(now().data).toEqual(atStep(2));
    });

    it('has no answer offline, also before the first profile', async () => {
      onTestFinished(() => onlineManager.setOnline(true));
      onlineManager.setOnline(false);
      const page = new QueryClient();
      onTestFinished(() => page.clear());
      const observer = new QueryObserver<Profile>(page, {
        queryKey: profileKey,
        queryFn: () => new Promise<Profile>((resolve) => reads.push(resolve)),
      });
      onTestFinished(observer.subscribe(() => {}));
      const outcome = vi.fn();
      askWhetherThere(page, hasBegun).catch(outcome);
      await vi.advanceTimersByTimeAsync(5);
      expect(outcome).toHaveBeenCalledExactlyOnceWith(noAnswer);
    });

    it('ends in silence and leaves a younger read of the rest of the page alone', async () => {
      const outcome = press();
      await vi.advanceTimersByTimeAsync(longestWaitMs - 1000);
      void client.refetchQueries({ queryKey: profileKey });
      expect(reads).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(1000);
      expect(outcome).toHaveBeenCalledExactlyOnceWith(noAnswer);

      expect(reads).toHaveLength(2);
      reads[1](atStep(2));
      await vi.advanceTimersByTimeAsync(5);
      expect(cachedStep()).toBe(2);
    });

    it.each([
      ['', 0],
      [', also after an older one said no', 1],
    ])('has no answer when the rest of the page drops its read%s', async (_label, older) => {
      if (older) void client.invalidateQueries({ queryKey: profileKey });
      const outcome = press();
      if (older) reads[0](atStep(0));
      await vi.advanceTimersByTimeAsync(5);
      expect(reads).toHaveLength(older + 1);
      await dropProfileReads(client);
      await vi.advanceTimersByTimeAsync(5);
      expect(outcome).toHaveBeenCalledExactlyOnceWith(noAnswer);
    });
  });
});
