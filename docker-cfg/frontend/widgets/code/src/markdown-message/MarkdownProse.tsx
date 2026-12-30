import React from 'react';
import ReactMarkdown, { type Options } from 'react-markdown';
import remarkEmoji from 'remark-emoji';

import { createMarkdownComponents } from './components';
import { hasEmojiName } from './emojiName';
import { plainClass, PROSE_STYLE, proseClass, rehypePlugins, REMARK_PLUGINS } from './pipeline';
import { looksLikePlainProse } from './plainText';
import { ProseFence } from './ProseFence';
import { buildSchema } from './sanitize';

export interface MarkdownProseProps {
  content: string;
  className?: string;
  size?: 'xs' | 'sm' | 'base';
  /** `false`: always paragraphs. Absent: a short text without markup is one tight block, as in `MarkdownMessage`. */
  plainText?: boolean;
}

/**
 * A finished text (an article, the description of a thing) as `MarkdownMessage` draws it, for a server component: the browser gets the HTML and not
 * the parser: 404 KB of compressed scripts and not 524 on a page of our reference site. Same plugins, same cleaning, same elements.
 *
 * In a page that is a client component, draw it in the server parent and hand it in as a ready node (`children` or a prop). Imported into a file with
 * `'use client'` it works too, and brings the parser back. For text that streams, collapses or needs `linkRules`: `MarkdownMessage`.
 */
export function MarkdownProse({ content, className = '', size = 'sm', plainText }: MarkdownProseProps) {
  const text = content.trim();
  if (plainText ?? looksLikePlainProse(text)) return <div className={plainClass(size, className)}>{text}</div>;
  // In the browser the names of emoji are a file of their own; here they cost nobody anything.
  const remarkPlugins: Options['remarkPlugins'] = hasEmojiName(text) ? [...REMARK_PLUGINS, remarkEmoji] : REMARK_PLUGINS;
  return (
    <div className={`select-text ${className}`}>
      <div className={proseClass(size, false)} style={PROSE_STYLE}>
        <ReactMarkdown
          remarkPlugins={remarkPlugins}
          rehypePlugins={rehypePlugins(buildSchema(undefined))}
          components={createMarkdownComponents(false, size, 'auto', ProseFence)}
        >
          {text}
        </ReactMarkdown>
      </div>
    </div>
  );
}
