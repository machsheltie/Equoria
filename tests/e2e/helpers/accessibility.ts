/**
 * What the accessibility specs measure on any page: axe, the contrast of text over a
 * painting, and whether what holds the keyboard shows it.
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// WCAG tags scanned. 2.1 AA is the project's documented target (gold tokens
// are WCAG-AA-documented per the issue description).
const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

const failImpacts = new Set(['critical', 'serious']);

type AxeViolation = {
  id: string;
  impact?: string | null;
  help: string;
  helpUrl: string;
  nodes: Array<{ target: string[]; failureSummary?: string }>;
};

type AxeRuleResult = {
  id: string;
  nodes: Array<{
    target: unknown[];
    any?: Array<{ data?: Record<string, unknown> | null }>;
  }>;
};

type AxeRunResults = {
  passes: AxeRuleResult[];
  violations: AxeRuleResult[];
  incomplete: AxeRuleResult[];
};

/**
 * Flatten axe's `color-contrast` rule into one row per checked text node:
 * the foreground/background it computed, the ratio, and the ratio required.
 * `incomplete` rows are nodes axe could not decide (text over an image,
 * gradient or translucent layer) and are kept so they are never mistaken for
 * passes.
 */
function contrastEvidence(results: AxeRunResults) {
  const rows: Array<Record<string, unknown>> = [];
  const groups: Array<[string, AxeRuleResult[]]> = [
    ['pass', results.passes],
    ['fail', results.violations],
    ['undecided', results.incomplete],
  ];
  for (const [outcome, list] of groups) {
    for (const rule of list.filter((r) => r.id === 'color-contrast')) {
      for (const node of rule.nodes) {
        const data = node.any?.[0]?.data ?? {};
        rows.push({
          outcome,
          target: node.target.join(' '),
          fgColor: data.fgColor ?? null,
          bgColor: data.bgColor ?? null,
          contrastRatio: data.contrastRatio ?? null,
          expectedContrastRatio: data.expectedContrastRatio ?? null,
          fontSize: data.fontSize ?? null,
          fontWeight: data.fontWeight ?? null,
          messageKey: data.messageKey ?? null,
        });
      }
    }
  }
  return rows;
}

/**
 * Run axe on the current page, attach the full report, log a concise
 * breakdown, and assert zero critical/serious violations. moderate/minor
 * are reported but not failed (why: accessibility.spec.ts).
 */
export async function assertNoCriticalA11yViolations(
  page: Page,
  surfaceName: string,
  options: { disableRules?: string[] } = {}
) {
  let builder = new AxeBuilder({ page }).withTags(wcagTags);
  if (options.disableRules?.length) builder = builder.disableRules(options.disableRules);
  const results = await builder.analyze();

  const violations = results.violations as AxeViolation[];

  // Always attach the raw axe report for the surface (visible in HTML report)
  await test.info().attach(`axe-${surfaceName}.json`, {
    body: JSON.stringify(violations, null, 2),
    contentType: 'application/json',
  });

  // Equoria-oey96.10: the computed contrast axe measured on every text node it
  // checked (passes, failures and the nodes it could not decide), so contrast
  // is recorded as measured values rather than inferred from the token sheet.
  await test.info().attach(`contrast-${surfaceName}.json`, {
    body: JSON.stringify(contrastEvidence(results as unknown as AxeRunResults), null, 2),
    contentType: 'application/json',
  });

  const byImpact = (impact: string) => violations.filter((v) => (v.impact ?? 'unknown') === impact);

  const critical = byImpact('critical');
  const serious = byImpact('serious');
  const moderate = byImpact('moderate');
  const minor = byImpact('minor');

  // Surface ALL findings in the test log so a11y debt stays visible.

  console.log(
    `[a11y:${surfaceName}] critical=${critical.length} serious=${serious.length} ` +
      `moderate=${moderate.length} minor=${minor.length}`
  );
  for (const v of violations) {
    console.log(
      `  [${v.impact ?? 'unknown'}] ${v.id}: ${v.help} ` +
        `(${v.nodes.length} node(s)) ${v.helpUrl}`
    );
  }

  const blocking = violations.filter((v) => failImpacts.has((v.impact ?? '') as string));

  const blockingSummary = blocking
    .map(
      (v) =>
        `\n  • [${v.impact}] ${v.id} — ${v.help}\n` +
        `    ${v.helpUrl}\n` +
        v.nodes
          .slice(0, 5)
          .map((n) => `    target: ${n.target.join(' ')}`)
          .join('\n')
    )
    .join('');

  expect(
    blocking,
    `[${surfaceName}] axe found ${blocking.length} critical/serious ` +
      `accessibility violation(s):${blockingSummary}`
  ).toEqual([]);
}

export interface FocusedStop {
  tag: string;
  role?: string | null;
  name?: string;
  outline?: string;
  borderColor?: string;
  boxShadow?: string;
  visibleIndicator?: boolean;
  outlineIndicator?: boolean;
}

/** What holds the keyboard now, and whether it paints a focus indicator. */
export function focusedStop(page: Page): Promise<FocusedStop> {
  return page.evaluate(async () => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return { tag: 'body' };
    // Focus styles may transition in; read them once they have settled.
    // Only transitions: a looping animation would never finish.
    await Promise.all(
      el
        .getAnimations()
        .filter((a) => a instanceof CSSTransition)
        .map((a) => a.finished.catch(() => undefined))
    );
    const cs = getComputedStyle(el);
    const opaque = (color: string) => !/^rgba\([^)]*,\s*0\)$/.test(color.trim());
    const hasOutline =
      cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 && opaque(cs.outlineColor);
    // A shadow counts only if one layer has a visible color and a non-zero
    // blur or spread (Tailwind leaves transparent 0px ring layers behind).
    const hasShadow = (cs.boxShadow.match(/rgba?\([^)]*\)[^,]*/g) ?? []).some((layer) => {
      const color = layer.match(/rgba?\([^)]*\)/)?.[0] ?? '';
      const lengths = (layer.slice(color.length).match(/-?[\d.]+px/g) ?? []).map(parseFloat);
      return opaque(color) && lengths.slice(2).some((n) => n !== 0);
    });
    return {
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute('role'),
      name: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 60),
      outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
      borderColor: cs.borderTopColor,
      boxShadow: cs.boxShadow,
      visibleIndicator: hasOutline || hasShadow,
      outlineIndicator: hasOutline,
    };
  });
}

/**
 * Press Tab up to `maxStops` times from where the page left focus and record what
 * took focus and whether it painted a focus indicator (an outline, or a box
 * shadow — which forced-colors mode removes). Evidence only: attached, never
 * asserted, so the keyboard findings are recorded as measured.
 */
export async function keyboardSweep(page: Page, label: string, maxStops = 15) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const stops: FocusedStop[] = [];
  for (let i = 0; i < maxStops; i += 1) {
    await page.keyboard.press('Tab');
    stops.push(await focusedStop(page));
  }
  await test.info().attach(`keyboard-${label}.json`, {
    body: JSON.stringify(stops, null, 2),
    contentType: 'application/json',
  });
}

/**
 * Grow the viewport to the page's full height, so that boxes are measured in the same
 * layout the capture paints (a fullPage capture resizes the viewport itself and moves
 * anything sized to the screen). Returns the size to set again afterwards.
 */
async function growToFullHeight(page: Page) {
  const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
  const fullHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: viewport.width, height: Math.min(fullHeight, 8000) });
  await page.evaluate(() => window.scrollTo(0, 0));
  // The taller window brings more pictures into sight and the page may lay itself out
  // again: measure and capture once it stands still.
  await page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const stand = () =>
      [...document.querySelectorAll('body *')].reduce(
        (sum, element) => sum + element.getBoundingClientRect().top,
        [...document.images].filter((picture) => !picture.complete).length
      );
    for (let still = 0, last = NaN, looks = 0; still < 10 && looks < 300; looks += 1) {
      await frame();
      const now = stand();
      still = now === last ? still + 1 : 0;
      last = now;
    }
  });
  return viewport;
}

/**
 * Measure contrast for the text axe could not score (text over the painted
 * backdrop, a gradient or a translucent panel). The text is hidden, the page
 * is captured, and every captured pixel behind each text box is compared with
 * the text's computed color (inside the element's content box and around its own
 * words, where its text paints, cut to the part its clipping ancestors show — text scrolled out of a
 * scroll container is listed in `clippedOut`, not sampled): `worstRatio` uses
 * the backdrop pixel closest in
 * luminance to the text (5th percentile of ratios, so a stray icon pixel does
 * not decide it) and `medianRatio` the typical pixel. Attached as evidence, and
 * a text box whose `worstRatio` is below its minimum fails (q345, Equoria-oey96.10).
 * With an open dialog, `within` keeps to it: the page behind it is covered.
 */
export async function sampledContrast(page: Page, label: string, within?: string) {
  const builder = new AxeBuilder({ page }).withRules(['color-contrast']);
  const axe = await (within ? builder.include(within) : builder).analyze();
  const selectors = (axe.incomplete as unknown as AxeRuleResult[])
    .filter((r) => r.id === 'color-contrast')
    .flatMap((r) => r.nodes)
    .map((n) => n.target)
    .filter((t) => t.length === 1 && typeof t[0] === 'string')
    .map((t) => t[0] as string);

  const viewport = await growToFullHeight(page);

  const { boxes, clippedOut } = await page.evaluate((sels) => {
    const clippedOut: string[] = [];
    const boxes = sels.flatMap((sel) => {
      const el = document.querySelector(sel) as HTMLElement | null;
      if (!el) return [];
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      // Sample the content box: text never paints in the padding or border, and
      // a rounded element's border box includes corner pixels outside its own
      // background (Equoria-3m6bm: the narrow Equip button's 12px corners showed
      // the dark bar behind it on over 5% of its box, reading 1.00:1).
      const inset = (side: 'top' | 'right' | 'bottom' | 'left') =>
        (parseFloat(cs.getPropertyValue(`padding-${side}`)) || 0) +
        (parseFloat(cs.getPropertyValue(`border-${side}-width`)) || 0);
      let left = r.left + inset('left');
      let top = r.top + inset('top');
      let right = r.right - inset('right');
      let bottom = r.bottom - inset('bottom');
      // Around the element's own words: a badge inside it has a ground of its own
      // (the count on the stable's Refine button, Equoria-7ho8q.6.10).
      const lines = [...el.childNodes]
        .filter((node) => node instanceof Text && node.textContent?.trim())
        .flatMap((node) => {
          const words = document.createRange();
          words.selectNodeContents(node);
          return [...words.getClientRects()];
        })
        .filter(({ width, height }) => width > 0 && height > 0);
      if (lines.length > 0) {
        left = Math.max(left, Math.min(...lines.map((line) => line.left)));
        right = Math.min(right, Math.max(...lines.map((line) => line.right)));
        top = Math.max(top, Math.min(...lines.map((line) => line.top)));
        bottom = Math.min(bottom, Math.max(...lines.map((line) => line.bottom)));
      }
      // Keep only the part its clipping ancestors let paint: text scrolled
      // past a scroll container's edge is not on screen, and sampling there
      // measures whatever lies beyond the container (Equoria-4t8l4: the
      // horse page's Pedigree tab sat right of the overflowing tab list's
      // visible area, over the page backdrop). An ancestor clips the element
      // only if it is on its containing-block chain: an absolute or fixed
      // element escapes the overflow of ancestors below its containing block.
      const fixedCb = (s: CSSStyleDeclaration) =>
        s.transform !== 'none' ||
        s.perspective !== 'none' ||
        s.filter !== 'none' ||
        s.backdropFilter !== 'none' ||
        /paint|layout|strict|content/.test(s.contain) ||
        /transform|perspective|filter/.test(s.willChange);
      const modeOf = (s: CSSStyleDeclaration) =>
        s.position === 'fixed' ? 'fixed' : s.position === 'absolute' ? 'abs' : 'flow';
      const htmlClips = getComputedStyle(document.documentElement).overflow !== 'visible';
      const fullyClipped = () => right - left < 2 || bottom - top < 2;
      if (fullyClipped()) return [];
      let mode = modeOf(cs);
      for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
        const as = getComputedStyle(a);
        if (mode === 'fixed' && !fixedCb(as)) continue;
        if (mode === 'abs' && as.position === 'static' && !fixedCb(as)) continue;
        // body's overflow moves to the viewport unless html has its own.
        const clips = a !== document.body || htmlClips;
        if (clips && (as.overflowX !== 'visible' || as.overflowY !== 'visible')) {
          const ar = a.getBoundingClientRect();
          // The clip edge is the padding box, scrollbars excluded.
          const cl = ar.left + a.clientLeft;
          const ct = ar.top + a.clientTop;
          if (as.overflowX !== 'visible') {
            left = Math.max(left, cl);
            right = Math.min(right, cl + a.clientWidth);
          }
          if (as.overflowY !== 'visible') {
            top = Math.max(top, ct);
            bottom = Math.min(bottom, ct + a.clientHeight);
          }
        }
        mode = modeOf(as);
      }
      if (fullyClipped()) {
        clippedOut.push(sel);
        return [];
      }
      const x = left;
      const y = top;
      const w = right - left;
      const h = bottom - top;
      return [
        {
          sel,
          text: (el.textContent ?? '').trim().slice(0, 40),
          x: x + window.scrollX,
          y: y + window.scrollY,
          w,
          h,
          color: cs.color,
          fontSize: parseFloat(cs.fontSize),
          fontWeight: Number(cs.fontWeight) || 400,
        },
      ];
    });
    return { boxes, clippedOut };
  }, selectors);

  const hide = await page.addStyleTag({
    content:
      '*{color:transparent!important;-webkit-text-fill-color:transparent!important;' +
      'text-shadow:none!important;caret-color:transparent!important}',
  });
  const shot = await page.screenshot({ animations: 'disabled' });
  await hide.evaluate((node) => node.remove());
  await page.setViewportSize(viewport);
  await test.info().attach(`contrast-backdrop-${label}.png`, {
    body: shot,
    contentType: 'image/png',
  });

  const rows = await page.evaluate(
    async ({ png, items }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return [];
      ctx.drawImage(img, 0, 0);
      const lin = (c: number) => {
        const v = c / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      const lum = (r: number, g: number, b: number) =>
        0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      return items.flatMap((it) => {
        // Only rgb()/rgba() is parsed; any other color syntax is skipped, not guessed.
        if (!/^rgba?\(/.test(it.color)) return [];
        // Gradient-clipped text paints with a transparent color: not measurable here.
        if (it.color === 'rgba(0, 0, 0, 0)') return [];
        const m = it.color.match(/[\d.]+/g)?.map(Number) ?? [];
        if (m.length < 3) return [];
        const alpha = m.length > 3 ? m[3] : 1;
        const x0 = Math.max(0, Math.floor(it.x));
        const y0 = Math.max(0, Math.floor(it.y));
        const w = Math.min(Math.ceil(it.w), img.width - x0);
        const h = Math.min(Math.ceil(it.h), img.height - y0);
        if (w < 1 || h < 1) return [];
        const px = ctx.getImageData(x0, y0, w, h).data;
        const ratios: number[] = [];
        for (let i = 0; i < px.length; i += 4 * 3) {
          const [br, bg, bb] = [px[i], px[i + 1], px[i + 2]];
          // Translucent text is blended over the pixel it sits on.
          const fr = m[0] * alpha + br * (1 - alpha);
          const fg = m[1] * alpha + bg * (1 - alpha);
          const fb = m[2] * alpha + bb * (1 - alpha);
          ratios.push(ratio(lum(fr, fg, fb), lum(br, bg, bb)));
        }
        ratios.sort((a, b) => a - b);
        const large = it.fontSize >= 24 || (it.fontSize >= 18.66 && it.fontWeight >= 700);
        const required = large ? 3 : 4.5;
        const worst = ratios[Math.floor(ratios.length * 0.05)];
        return [
          {
            target: it.sel,
            text: it.text,
            color: it.color,
            fontSize: it.fontSize,
            fontWeight: it.fontWeight,
            required,
            worstRatio: Math.round(worst * 100) / 100,
            medianRatio: Math.round(ratios[Math.floor(ratios.length / 2)] * 100) / 100,
            meetsAtWorst: worst >= required,
          },
        ];
      });
    },
    { png: shot.toString('base64'), items: boxes }
  );

  await test.info().attach(`contrast-sampled-${label}.json`, {
    body: JSON.stringify(
      { undecidedByAxe: selectors.length, measured: rows.length, clippedOut, rows },
      null,
      2
    ),
    contentType: 'application/json',
  });

  // Owner ruling q345: measured text contrast was record-only until the color
  // fixes (Equoria-oey96.74-.78) landed; now a text box whose worst sampled
  // backdrop pixel is under its WCAG 1.4.3 minimum (4.5:1, 3:1 for large text)
  // fails the page.
  const failing = rows.filter((row) => !row.meetsAtWorst);
  expect(
    failing,
    `${label}: sampled text below its WCAG 1.4.3 minimum:
${JSON.stringify(failing, null, 2)}`
  ).toEqual([]);
}

/**
 * The signs under `within` that stand out less than 3:1 from what is behind them (WCAG
 * 1.4.11): every SVG, and every shape cut out of a `::before` or `::after` by a mask.
 * The page is captured with and without its signs, so the pixels that differ are a
 * sign's own, whatever gave it its color. Its strongest pixel counts: the edge of a thin
 * line is always blended with the ground.
 */
export async function faintSigns(page: Page, within: string) {
  const viewport = await growToFullHeight(page);
  const signs = await page.evaluate((scope) => {
    const parts = [...document.querySelectorAll(`:is(${scope}) *`)];
    const isMasked = (part: Element, pseudo: string) => {
      const look = getComputedStyle(part, pseudo);
      return look.content !== 'none' && look.maskImage !== 'none';
    };
    return parts.flatMap((part) => {
      const kinds = [
        ...(part instanceof SVGSVGElement ? ['svg'] : []),
        ...['before', 'after'].filter((side) => isMasked(part, `::${side}`)),
      ];
      const { x, y, width, height } = part.getBoundingClientRect();
      const isSeen = part.checkVisibility({ visibilityProperty: true, opacityProperty: true });
      if (kinds.length === 0 || !isSeen || width <= 1 || height <= 1) return [];
      part.setAttribute('data-measured-sign', kinds.join(' '));
      const name = part.getAttribute('class') || part.parentElement?.getAttribute('class');
      return [{ sign: `${name} (${kinds.join(', ')})`, x, y, width, height }];
    });
  }, within);
  const shoot = async () => (await page.screenshot({ animations: 'disabled' })).toString('base64');
  const shown = await shoot();
  const hide = await page.addStyleTag({
    content:
      '[data-measured-sign~="svg"],[data-measured-sign~="before"]::before,' +
      '[data-measured-sign~="after"]::after{visibility:hidden!important}',
  });
  const hidden = await shoot();
  await hide.evaluate((node) => {
    node.remove();
    for (const part of document.querySelectorAll('[data-measured-sign]'))
      part.removeAttribute('data-measured-sign');
  });
  await page.setViewportSize(viewport);

  const measured = await page.evaluate(
    async ({ pngs, items }) => {
      const pens = await Promise.all(
        pngs.map(async (png) => {
          const picture = new Image();
          picture.src = `data:image/png;base64,${png}`;
          await picture.decode();
          const canvas = document.createElement('canvas');
          canvas.width = picture.width;
          canvas.height = picture.height;
          const pen = canvas.getContext('2d', { willReadFrequently: true })!;
          pen.drawImage(picture, 0, 0);
          return pen;
        })
      );
      const light = (data: Uint8ClampedArray, at: number) => {
        const [r, g, b] = [0, 1, 2].map((part) => {
          const value = data[at + part] / 255;
          return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      return items.map(({ sign, x, y, width, height }) => {
        const [own, ground] = pens.map(
          (pen) =>
            pen.getImageData(
              Math.floor(x),
              Math.floor(y),
              Math.ceil(width) + 1,
              Math.ceil(height) + 1
            ).data
        );
        let ratio = 1;
        for (let at = 0; at < own.length; at += 4) {
          const [one, other] = [light(own, at), light(ground, at)];
          ratio = Math.max(ratio, (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05));
        }
        return { sign, ratio: Math.round(ratio * 100) / 100 };
      });
    },
    { pngs: [shown, hidden], items: signs }
  );
  expect(measured.length, 'signs were measured').toBeGreaterThan(0);

  // The weakest of each kind of sign.
  const weakest = new Map<string, number>();
  for (const { sign, ratio } of measured)
    weakest.set(sign, Math.min(ratio, weakest.get(sign) ?? Infinity));
  const found = [...weakest].map(([sign, ratio]) => `${sign}: ${ratio}:1`);
  await test.info().attach('signs.json', {
    body: JSON.stringify(found, null, 2),
    contentType: 'application/json',
  });
  return found.filter((_, index) => [...weakest.values()][index] < 3);
}
