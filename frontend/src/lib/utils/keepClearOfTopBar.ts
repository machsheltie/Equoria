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
export function keepClearOfTopBar(
  target: HTMLElement,
  heading = target,
  { stopOnScroll = false } = {}
) {
  const bar = document.querySelector('.equoria-top-hud');
  if (!bar) return undefined;
  let barHeight = bar.getBoundingClientRect().height;
  let place = landingPlace();
  const position = () => ({ y: window.scrollY, targetTop: target.getBoundingClientRect().top });
  let lastPosition: ReturnType<typeof position> | undefined;
  let scrollMovement = 0;

  function trackScroll() {
    const current = position();
    const previous = lastPosition;
    if (!previous) {
      // The native fragment jump can arrive a frame later. Begin following it
      // once the target reaches the scroll padding or the document's limit.
      const scroller = document.scrollingElement;
      if (!scroller) return false;
      const desired = current.y + current.targetTop - landingPlace().top;
      const reachable = Math.min(
        Math.max(0, desired),
        scroller.scrollHeight - scroller.clientHeight
      );
      if (Math.abs(current.y - reachable) > 1) return false;
    }
    lastPosition = current;
    // Scroll anchoring can change scrollY while keeping the post in place.
    // Add the viewport movement across scrolls, including fractions of a pixel.
    if (previous && current.y !== previous.y) {
      scrollMovement += current.targetTop - previous.targetTop;
      if (Math.abs(scrollMovement) >= 1) {
        stop();
        return true;
      }
    }
    return false;
  }

  const observer = new ResizeObserver(() => {
    // A resize and a scroll can be delivered in the same rendering cycle.
    if (stopOnScroll && trackScroll()) return;
    const height = bar.getBoundingClientRect().height;
    const { top } = heading.getBoundingClientRect();
    const covered = top >= barHeight && top < height;
    const leftLow =
      height < barHeight && Math.abs(target.getBoundingClientRect().top - place.top) < place.line;
    if ((covered || leftLow) && (!stopOnScroll || lastPosition)) {
      target.scrollIntoView({ behavior: 'auto', block: 'start' });
      if (stopOnScroll) {
        lastPosition = position();
        scrollMovement = 0;
      }
    }
    barHeight = height;
    place = landingPlace();
  });

  if (stopOnScroll) window.addEventListener('scroll', trackScroll, { passive: true });
  observer.observe(bar, { box: 'border-box' });
  return stop;

  function stop() {
    observer.disconnect();
    if (stopOnScroll) {
      window.removeEventListener('scroll', trackScroll);
    }
  }
}
