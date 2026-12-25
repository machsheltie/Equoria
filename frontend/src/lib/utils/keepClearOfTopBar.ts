/** Where an anchor lands (the page's room for the top bar), and the size of a line of text. */
function landingPlace() {
  const root = getComputedStyle(document.documentElement);
  return { top: parseFloat(root.scrollPaddingTop), line: parseFloat(root.fontSize) };
}

/**
 * The top bar can change height after an anchor has landed. Land again when it does.
 * It grows when the unread count arrives late, and would cover the heading (Equoria-0uou6).
 * It loses a row when its own font replaces a wider fallback one: the browser holds the
 * target where it was, a row's height too low (Equoria-15h6t). A target the player has
 * scrolled elsewhere is left alone; the line's leeway is for text that moved as the font came.
 */
export function keepClearOfTopBar(target: HTMLElement, heading = target) {
  const bar = document.querySelector('.equoria-top-hud');
  if (!bar) return undefined;
  let barHeight = bar.getBoundingClientRect().height;
  let place = landingPlace();
  const observer = new ResizeObserver(() => {
    const height = bar.getBoundingClientRect().height;
    const { top } = heading.getBoundingClientRect();
    const covered = top >= barHeight && top < height;
    const leftLow =
      height < barHeight && Math.abs(target.getBoundingClientRect().top - place.top) < place.line;
    if (covered || leftLow) {
      target.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
    barHeight = height;
    place = landingPlace();
  });
  observer.observe(bar, { box: 'border-box' });
  return () => observer.disconnect();
}
