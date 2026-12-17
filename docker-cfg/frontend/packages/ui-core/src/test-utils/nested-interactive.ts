/**
 * Test helper: interactive elements nested inside another one, by tag nesting in server-rendered HTML.
 *
 * A button inside a button (or a link) is invalid HTML, a screen-reader trap and a React hydration error; the
 * safety tests of the complex components assert this is empty (packages/@dev/completed/complex-components-safety).
 */
export function nestedInteractive(html: string): string[] {
  const stack: string[] = [];
  const found: string[] = [];
  for (const match of html.matchAll(/<(\/?)(button|a)\b[^>]*?(\/?)>/g)) {
    const [, closing, tag, selfClosing] = match;
    if (selfClosing) continue;
    if (closing) stack.pop();
    else {
      if (stack.length > 0) found.push(`${stack.join('>')}>${tag}`);
      stack.push(tag!);
    }
  }
  return found;
}
