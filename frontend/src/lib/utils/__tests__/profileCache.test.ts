/**
 * Equoria-8czo4: what the server answered to a change stays in the profile cache, whatever
 * a profile read from before the change does. Real React Query client, no network.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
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
});
