/** A refusal arrives beside its button, which on a phone may be off the screen. */
export const showRefusal = (refusal: HTMLElement | null) =>
  refusal?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
