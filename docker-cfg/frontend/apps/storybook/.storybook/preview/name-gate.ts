import axe from 'axe-core';

const RULE = 'label-content-name-mismatch';

/**
 * What a control shows stands in its accessible name (WCAG 2.5.3): whoever speaks to the page says what they see. axe has the rule on by default since
 * 4.14, so a project with that axe fails on our control and not on its own (npm 2.1.792). Blocks in the test run for every story.
 *
 * Beside the a11y addon, not through its options: a global `runOnly` would be merged into the stories with `a11y: { test: 'error' }` and narrow their
 * full check to this one rule. Those run it already.
 */
export async function checkControlNames(context: { id: string; parameters?: Record<string, unknown> }): Promise<void> {
  if (!('__vitest_browser__' in globalThis)) return;
  const a11y = context.parameters?.a11y as { test?: string } | undefined;
  if (a11y?.test === 'error' || a11y?.test === 'off') return;
  // Text that still fades in counts as unseen, so the same story passed or failed by chance (2026-12-27).
  const running = document.getAnimations().filter((one) => Number.isFinite(Number(one.effect?.getComputedTiming().endTime)));
  await Promise.race([Promise.allSettled(running.map((one) => one.finished)), new Promise((resolve) => setTimeout(resolve, 1500))]);
  const { violations } = await axe.run(document.body, { runOnly: [RULE], rules: { [RULE]: { enabled: true } }, resultTypes: ['violations'] });
  const controls = violations.flatMap((violation) => violation.nodes.map((node) => node.html.slice(0, 300)));
  if (controls.length) {
    throw Error(`Story "${context.id}" has ${controls.length} control(s) whose visible text is not in the accessible name (${RULE}):\n${controls.join('\n')}`);
  }
}
