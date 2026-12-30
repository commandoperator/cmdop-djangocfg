import type { CSSProperties } from 'react';
import type { Options } from 'react-markdown';
import rehypeExternalLinks from 'rehype-external-links';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import remarkSmartypants from 'remark-smartypants';

import type { SanitizeSchema } from './sanitize';

/*
 * What `MarkdownMessage` (browser) and `MarkdownProse` (server) share. Both parse, clean and dress a text by this file alone, so
 * what is safe in one is safe in the other. No hook and nothing of the browser here.
 */

type Size = 'xs' | 'sm' | 'base';

/**
 * Shared remark plugin chain. Hoisted to a module constant so its
 * reference is stable across every block render in streaming mode —
 * otherwise a fresh array each render would defeat ReactMarkdown's own
 * internal memoization and force every block to re-process.
 *
 * Order is load-bearing:
 *   1. `remark-gfm` — tables, strikethrough, autolinks, task lists.
 *   2. `remark-breaks` — chat convention: single `\n` → `<br>`.
 *   3. `remark-smartypants` — typographic substitutions.
 *   4. `remark-emoji` — `:smile:` → 😄, only for a text that has a name in it (`./emoji`).
 */
export const REMARK_PLUGINS: NonNullable<Options['remarkPlugins']> = [remarkGfm, remarkBreaks, remarkSmartypants];

/** Inline HTML is parsed, then cleaned by the schema, then links that lead away are marked. The order is what makes it safe. */
export const rehypePlugins = (schema: SanitizeSchema): NonNullable<Options['rehypePlugins']> => [
  rehypeRaw,
  [rehypeSanitize, schema],
  [rehypeExternalLinks, { target: '_blank', rel: ['noopener', 'noreferrer'] }],
];

/** Body text size class for the plain-text / prose wrapper. */
const SIZE_TO_TEXT: Record<'xs' | 'sm' | 'base', string> = {
  xs: 'text-xs',
  sm: 'text-sm',
  base: 'text-base',
};

/** Tailwind-typography modifier per size level. */
const SIZE_TO_PROSE: Record<'xs' | 'sm' | 'base', string> = {
  xs: 'prose-xs',
  sm: 'prose-sm',
  base: 'prose-base',
};

/** The class of a text without any markdown. */
export const plainClass = (size: Size, className: string): string =>
  `select-text ${SIZE_TO_TEXT[size]} font-normal antialiased leading-snug break-words whitespace-pre-wrap ${className}`;

/** The wrapper's classes: one for the finished text, the streamed one and the one that the server draws, so all three look the same. */
export const proseClass = (size: Size, isUser: boolean): string => `
    prose ${SIZE_TO_PROSE[size]} max-w-none break-words overflow-hidden ${SIZE_TO_TEXT[size]} font-normal antialiased
    ${isUser ? 'prose-invert' : 'dark:prose-invert'}
    [&>*]:leading-relaxed
    [&>*:first-child]:mt-0 [&>*:last-child]:mb-0
    [&_p]:my-2
    [&_ul]:my-2 [&_ol]:my-2 [&_ul]:pl-5 [&_ol]:pl-5
    [&_li]:my-1 [&_li>p]:my-0
    [&_h1]:mt-4 [&_h1]:mb-2 [&_h1]:text-base [&_h1]:font-semibold
    [&_h2]:mt-3.5 [&_h2]:mb-1.5 [&_h2]:text-[15px] [&_h2]:font-semibold
    [&_h3]:mt-3 [&_h3]:mb-1 [&_h3]:text-sm [&_h3]:font-medium
    [&_h4]:mt-3 [&_h4]:mb-1 [&_h4]:text-sm [&_h4]:font-medium
  `;

export const PROSE_STYLE = {
  // Inherit colors from parent — fixes issues with external CSS
  // variables overriding prose tokens.
  '--tw-prose-body': 'inherit',
  '--tw-prose-headings': 'inherit',
  '--tw-prose-bold': 'inherit',
  '--tw-prose-links': 'inherit',
  color: 'inherit',
} as CSSProperties;
