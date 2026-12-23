// Every language at 200% zoom: each control on the home page and every tool page shows a focus ring that
// isn't cut off, and its spoken name contains its visible label. Runs in its own CI job (tag @languages).
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PAGES, SITE_LANGS } from '../src/seo';

// A 1280px window at 200% zoom: half the CSS pixels, twice the density. Reduced motion skips the focus transitions.
const width = 640;
test.use({ viewport: { width, height: 450 }, deviceScaleFactor: 2, contextOptions: { reducedMotion: 'reduce' } });

/** Focuses every control inside `scope` in turn. Returns what is wrong and marks each control it names with data-a11y. */
const focusProblems = (page: Page, scope: string) =>
  page.evaluate((scope) => {
    // The buttons that only appear with a file open have translated labels too.
    for (const node of document.querySelectorAll<HTMLButtonElement>('#run, #cancel, #result, #download')) {
      node.hidden = false;
      node.disabled = false;
    }
    const found: { id: number; problem: string }[] = [];
    const report = (node: Element, problem: string) => {
      const id = Number(node.getAttribute('data-a11y') ?? document.querySelectorAll('[data-a11y]').length);
      node.setAttribute('data-a11y', String(id));
      found.push({ id, problem });
    };
    const ring = (node: Element) => {
      const { outlineStyle, outlineWidth, outlineColor, boxShadow, borderColor } = getComputedStyle(node);
      return [outlineStyle === 'none' ? '' : outlineStyle + outlineWidth + outlineColor, boxShadow, borderColor].join();
    };
    if (document.documentElement.scrollWidth > innerWidth) report(document.documentElement, `page is ${document.documentElement.scrollWidth}px wide`);

    for (const node of document.querySelector(scope)!.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex="0"]')) {
      if (!node.checkVisibility({ visibilityProperty: true }) || node.matches(':disabled')) continue;
      (document.activeElement as HTMLElement | null)?.blur();
      // The ring may be drawn on the control or on the label around it.
      const holders = [node, node.closest('label')].filter((holder) => holder !== null);
      const before = holders.map(ring);
      node.focus();
      if (document.activeElement !== node) continue;
      const holder = holders.find((each, i) => ring(each) !== before[i]);
      if (!holder) {
        report(node, 'no visible focus');
        continue;
      }
      holder.scrollIntoView({ block: 'center', inline: 'nearest' });
      const style = getComputedStyle(holder);
      const reach = style.outlineStyle === 'none' ? 0 : Math.max(0, parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset));
      const box = holder.getBoundingClientRect();
      const [left, right] = [box.left - reach, box.right + reach];
      if (left < -0.5 || right > innerWidth + 0.5) report(node, 'focus ring runs off the page');
      for (let parent = holder.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        // Only the directions this box really clips (overflow-x: clip leaves top and bottom open).
        const { overflowX, overflowY, overflowClipMargin } = getComputedStyle(parent);
        const r = parent.getBoundingClientRect();
        // overflow: clip can draw a little past the box (overflow-clip-margin); scrolling boxes can't.
        const grace = (value: string) => 0.5 + (value === 'clip' ? parseFloat(overflowClipMargin.replace(/^[a-z-]+\s*/, '')) || 0 : 0);
        const [gx, gy] = [grace(overflowX), grace(overflowY)];
        const sideways = overflowX !== 'visible' && (left < r.left - gx || right > r.right + gx);
        const upDown = overflowY !== 'visible' && (box.top - reach < r.top - gy || box.bottom + reach > r.bottom + gy);
        if (sideways || upDown)
          report(node, `focus ring is cut off by .${parent.className || parent.id || parent.tagName}`);
      }
      if (node.matches('a, button') && node.clientWidth && node.scrollWidth > node.clientWidth + 1) report(node, 'label does not fit');
    }
    return found;
  }, scope);

for (const lang of SITE_LANGS)
  test(`controls keep their focus ring and spoken name at 200% zoom: ${lang} @languages`, async ({ page }, testInfo) => {
    test.setTimeout(300_000);
    const failures: Record<string, unknown>[] = [];
    // The home page covers the header and footer, which are the same on every page.
    for (const { path, tool } of PAGES.filter((each) => each.lang === lang && (each.tool || each.path === `/${lang}/` || each.path === '/'))) {
      const scope = tool ? 'main' : 'body';
      await page.goto(path);
      const found = (await focusProblems(page, scope)).map(({ id, problem }) => ({ target: `[data-a11y="${id}"]`, problem }));
      const { violations } = await new AxeBuilder({ page }).include(scope).setLegacyMode().withRules('label-content-name-mismatch').analyze();
      for (const { nodes } of violations) for (const node of nodes) found.push({ target: node.target.join(' '), problem: 'spoken name lacks the visible label' });
      // Enough to fix a failure without running the test again.
      for (const { target, problem } of found) {
        const control = page.locator(target).first();
        const screenshot = testInfo.outputPath(`${failures.length}.png`);
        await control.scrollIntoViewIfNeeded();
        await page.screenshot({ path: screenshot });
        const label = (await control.innerText()).trim().slice(0, 80);
        failures.push({ problem, locale: lang, path, width, label, name: (await control.ariaSnapshot()).split('\n')[0], screenshot });
      }
    }
    expect(failures).toEqual([]);
  });
