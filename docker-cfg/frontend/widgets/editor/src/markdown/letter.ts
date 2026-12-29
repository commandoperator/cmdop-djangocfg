import { Extension, type AnyExtension, type JSONContent } from '@tiptap/core';

/**
 * What a letter may hold: paragraphs, line breaks, bold, italic, lists, quotes and links. A mail program shows no more, and the server's
 * `letter_from_markdown` keeps no more, so nobody can type or paste what would be lost on the way. `letter-cases.json` holds both sides to it.
 */
export const LETTER_KIT = {
  heading: false,
  codeBlock: false,
  code: false,
  strike: false,
  underline: false,
  horizontalRule: false,
} as const;

export function isLetterLink(url: string): boolean {
  return /^(?:https?:\/\/|mailto:)/i.test(url.trim());
}

interface Token {
  raw?: string;
  text?: string;
  block?: boolean;
  tokens?: Token[];
}

/** The lines as they were written, in one paragraph. */
function asWritten(raw = ''): JSONContent {
  const lines = raw.trim().split('\n');
  return {
    type: 'paragraph',
    content: lines.flatMap((line, i) => [...(i ? [{ type: 'hardBreak' }] : []), ...(line.trim() ? [{ type: 'text', text: line.trim() }] : [])]),
  };
}

const bold = (node: JSONContent): JSONContent => (node.type === 'text' ? { ...node, marks: [...(node.marks ?? []).filter((mark) => mark.type !== 'bold'), { type: 'bold' }] } : node);

/**
 * A text from elsewhere (a chat, an old draft) may hold more. Without these the editor drops such words in silence, and one heading empties the
 * whole letter. They stay as words, the way the server shows them: a heading as a bold line, a picture by its description, the rest as written.
 */
const KEPT: Record<string, (token: Token, inline: (tokens: Token[]) => JSONContent[]) => JSONContent> = {
  // "Best\n---" is a signature and no heading.
  heading: (token, inline) => (/^ {0,3}#/.test(token.raw ?? '') ? { type: 'paragraph', content: inline(token.tokens ?? []).map(bold) } : asWritten(token.raw)),
  code: (token) => asWritten(token.raw),
  hr: (token) => asWritten(token.raw),
  table: (token) => asWritten(token.raw),
  def: (token) => asWritten(token.raw),
  html: (token) => (token.block ? asWritten(token.raw) : { type: 'text', text: token.raw || ' ' }),
  codespan: (token) => ({ type: 'text', text: token.raw || ' ' }),
  del: (token) => ({ type: 'text', text: token.raw || ' ' }),
  image: (token) => ({ type: 'text', text: token.text || ' ' }),
};

export const LETTER_WORDS: AnyExtension[] = Object.entries(KEPT).map(([name, keep]) =>
  Extension.create({
    name: `letter-${name}`,
    markdownTokenName: name,
    parseMarkdown: (token, helpers) => keep(token as Token, (tokens) => helpers.parseInline(tokens as Parameters<typeof helpers.parseInline>[0])),
  }),
);
