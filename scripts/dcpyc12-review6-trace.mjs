/** Throwaway (Equoria-dcpyc.12 review 6): on GitHub's own copy, say why each press counted or not. */
import { readFileSync, writeFileSync } from 'node:fs';

const change = (file, from, to) => {
  const text = readFileSync(file, 'utf8');
  if (!text.includes(from)) throw new Error(`not found in ${file}: ${from}`);
  writeFileSync(
    file,
    text.replace(from, () => to)
  );
};

change(
  'frontend/src/hooks/useFreshPress.ts',
  `isMeant(event) &&
        isMadeSince(event.nativeEvent) &&
        (isFirst || event.detail <= 1) &&
        performance.now() >= changedAt.current + newTermsPauseMs,`,
  `[isMeant(event), isMadeSince(event.nativeEvent), isFirst || event.detail <= 1, performance.now() >= changedAt.current + newTermsPauseMs].every((one, at, all) => {
          if (at === 0) console.log('TRACE fresh ' + JSON.stringify({ all, now: performance.now(), shownSince: String(shownSince.current), changedAt: String(changedAt.current), detail: event.detail, ago: doneAgo(event.nativeEvent), terms: shown.current.slice(0, 12) }));
          return one;
        }),`
);
change(
  'frontend/src/components/training/grounds/useSettledPress.ts',
  '    isHeard.current = false;\n',
  `    console.log('TRACE settled ' + JSON.stringify({ now: performance.now(), heard: isHeard.current, began, live: String(liveSince.current), other: String(press.otherBegan) }));
    isHeard.current = false;\n`
);
change(
  'tests/e2e/training-double-tap.spec.ts',
  '  const sent: string[] = [];\n',
  `  const sent: string[] = [];
  page.on('console', (one) => { if (one.text().startsWith('TRACE')) console.log(one.text()); });
  await page.addInitScript(() => {
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'click'])
      window.addEventListener(type, (event) => {
        const on = (event.target as Element).closest?.('button, a');
        const { detail, pointerType, pointerId } = event as any;
        console.log('TRACE event ' + JSON.stringify({ type, now: performance.now(), stamp: event.timeStamp, detail, pointerType, pointerId, on: on?.getAttribute('aria-label') ?? on?.textContent?.slice(0, 30), disabled: on?.hasAttribute('disabled'), waiting: on?.getAttribute('aria-disabled') }));
      }, true);
  });\n`
);
