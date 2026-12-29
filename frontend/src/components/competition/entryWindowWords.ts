/** What the ridden entry window says about the player's horses as a whole (Equoria-xtbj5). */

/**
 * Said when every listed horse is refused. While a barn is Active only its horses are
 * listed, so the words say whose they are, by name once the barns have been read.
 */
export function noneCanEnterWords(barnName: string | undefined, someNotListed: boolean): string {
  if (barnName) return `No horse in ${barnName}, your Active barn, can enter this show.`;
  return someNotListed
    ? 'No horse in your Active barn can enter this show.'
    : 'None of your horses can enter this show.';
}

interface Stable {
  horseCount: number;
  loading: boolean;
  failed: boolean;
  barnName: string | undefined;
}

/** Said in place of the horse list when it is empty; undefined for a stable with no horses. */
export function noHorsesWords({
  horseCount,
  loading,
  failed,
  barnName,
}: Stable): string | undefined {
  if (horseCount === 0) {
    if (failed) return 'Your horses did not load.';
    return loading ? 'Your horses are still loading.' : undefined;
  }
  return barnName
    ? `Your Active barn, ${barnName}, has no horses to enter.`
    : 'Your horses are still loading.';
}
