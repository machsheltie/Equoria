"""Throwaway: plants one fault. Fails when the text to change is not there exactly once."""
import sys

cache = 'frontend/src/lib/utils/profileCache.ts'
page = 'frontend/src/pages/VerifyEmailPage.tsx'
faults = {
    'noHold': (cache, '    if (error && !isSignInOverError(error)) throw error;\n', ''),
    'noPaused': (cache, "    if (fetchStatus === 'paused') throw noAnswer;\n", ''),
    'oldRule': (page, ' && !mustOnboard(player)', ' && player.completedOnboarding !== false'),
    'twoReads': (cache, '      await answered;\n', '      await answered;\n      await queryClient.refetchQueries(profile);\n'),
    'noLimit': (cache, 'await answerInTime(async () => {', 'await (async (ask: () => Promise<void>) => ask())(async () => {'),
    # New in this round.
    'keepSilentRead': (cache, 'if (ownRead && readUnderWay() === ownRead) {', 'if (false as boolean) {'),
    'dropAnyRead': (cache, 'if (ownRead && readUnderWay() === ownRead) {', 'if (ownRead) {'),
    'looksSignedOut': (cache, "hasProfile ? 'none' : 'active'", "'none'"),
    'joinForEver': (cache, '          new Promise((resolve) => setTimeout(resolve, longestJoinMs)),\n', ''),
    'neverJoin': (cache, '      if (queryClient.isFetching(profile) > 0) {', '      if (false as boolean) {'),
    'droppedIsAnswer': (cache, '    if (!error && data && answersSoFar() === answersBefore) throw noAnswer;\n', ''),
    'noPending': (page, '        pending={isEntering}\n', ''),
    'losesFocus': (page, '        keepFocusWhilePending\n', ''),
    'movesHerAnyway': (page, 'if (onCard.current) navigate', 'navigate'),
}
path, old, new = faults[sys.argv[1]]
text = open(path, encoding='utf-8').read()
assert text.count(old) == 1, (sys.argv[1], text.count(old))
open(path, 'w', encoding='utf-8').write(text.replace(old, new))
