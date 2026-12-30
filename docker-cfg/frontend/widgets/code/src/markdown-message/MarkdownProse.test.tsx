import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import React from 'react';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MarkdownMessage } from './MarkdownMessage';
import { MarkdownProse } from './MarkdownProse';

const ARTICLE = `# A house by the sea

Two **bedrooms**, *a garden* and ~~no~~ a pool.
See [the plan](/plan) or [the agent](https://agent.example/x?a=1&b=2).

- [x] sea view
- [ ] garage

1. one
2. two

| Room | m² |
|---|---|
| Kitchen | 12 |

> "Quoted" -- by somebody...

![the house](https://img.example/a.jpg)

Inline \`code\` and <b>html</b> with a<br>break.

---
`;

const HOSTILE = [
  '<script>alert(1)</script>**x**',
  '<img src=x onerror="alert(1)"> **x**',
  '[x](javascript:alert(1)) and [y](JaVaScRiPt:alert(1)) and [z](data:text/html,<script>alert(1)</script>)',
  '<a href="javascript:alert(1)" onclick="alert(2)">x</a>\n\n<iframe src="https://evil.example"></iframe>',
  '<svg onload=alert(1)><circle/></svg>\n\n<style>*{display:none}</style>',
  '<form action="https://evil.example"><input name="p"><button>go</button></form>\n\n# x',
  '<div style="position:fixed;inset:0">x</div>\n\n<details open ontoggle=alert(1)><summary>s</summary></details>',
  '![x](javascript:alert(1)) ![y](https://a.example/"onerror="alert(1))',
];

const TEXTS = { plain: 'Just one line of text.', article: ARTICLE, empty: '', lines: 'one\ntwo\n\nthree', ...Object.fromEntries(HOSTILE.map((text, i) => [`hostile ${i}`, text])) };

describe('the server draws a finished text as the browser does', () => {
  it.each(Object.entries(TEXTS))('%s', (_, content) => {
    for (const size of ['xs', 'sm', 'base'] as const) {
      expect(renderToStaticMarkup(<MarkdownProse content={content} size={size} className="c" />)).toBe(
        renderToStaticMarkup(<MarkdownMessage content={content} size={size} className="c" />),
      );
    }
  });
});

it.each([true, false])('takes plainText=%s as the browser does', (plainText) => {
  for (const content of [TEXTS.plain, ARTICLE]) {
    const html = renderToStaticMarkup(<MarkdownProse content={content} plainText={plainText} />);
    expect(html).toBe(renderToStaticMarkup(<MarkdownMessage content={content} plainText={plainText} />));
    expect(html.includes('<p')).toBe(!plainText);
  }
});

it.each(HOSTILE)('nothing of %j can run', (content) => {
  const host = renderToStaticMarkup(<MarkdownProse content={content} />);
  expect(host).not.toMatch(/<(script|iframe|style|form|svg)|<[^>]*\son\w+=|<[^>]*(href|src)="\s*(javascript|data):|<[^>]*position:/i);
});

it('writes an emoji for its name, which the browser does once its table is there', () => {
  expect(renderToStaticMarkup(<MarkdownProse content={'# Good :smile:'} />)).toContain('😄');
});

it('shows the code of a fence before anything of the browser has come', () => {
  expect(renderToString(<MarkdownProse content={'Run:\n\n```bash\nmake <all>\n```'} />)).toContain('make &lt;all&gt;');
});

it('brings nothing to the browser but the fence', () => {
  const seen = new Map<string, string>();
  const walk = (file: string) => {
    if (seen.has(file)) return;
    const source = readFileSync(file, 'utf8');
    seen.set(file, source);
    if (/^['"]use client['"]/m.test(source)) return;
    for (const [, kind, path] of source.matchAll(/^(?:import|export)\s(type\s)?[^;]*?from\s'(\.[^']+)'/gm)) {
      const found = !kind && ['.ts', '.tsx', '/index.ts'].map((end) => join(dirname(file), path + end)).find(existsSync);
      if (found) walk(found);
    }
  };
  walk(join(import.meta.dirname, '../markdown-prose.ts'));
  const named = (all: [string, string][]) => all.map(([file]) => relative(import.meta.dirname, file));
  expect(seen.size).toBeGreaterThan(6);
  expect(named([...seen].filter(([, source]) => /^['"]use client['"]/m.test(source)))).toEqual(['ProseFence.tsx']);
  const onServer = [...seen].filter(([file]) => !file.endsWith('ProseFence.tsx'));
  expect(named(onServer.filter(([, source]) => /\buse(State|Effect|Memo|Callback|Ref|Context|SyncExternalStore)\b\(|React\.lazy|\bmemo\(/.test(source)))).toEqual([]);
  expect(seen.get(join(import.meta.dirname, 'ProseFence.tsx'))).not.toMatch(/^import (?!type)[^;]*'\.\//m);
});
