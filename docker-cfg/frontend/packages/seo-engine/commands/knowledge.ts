/** Static, inert documentation index from the same reviewed content as sitemap.
 * No MDX execution, filesystem paths, imports, expressions or server requests.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { mdxFromMarkdown } from 'mdast-util-mdx';
import { mdxjs } from 'micromark-extension-mdxjs';
import type { NextraSeoConfig } from '../core/types.js';
import { discoverRoutes } from '../core/routes.js';
import { stripFrontmatter } from '../core/extract.js';

interface Node {
  type: string;
  value?: string;
  alt?: string;
  children?: Node[];
}

const BLOCKS = new Set(['root', 'list', 'listItem', 'blockquote',
  'table', 'tableRow', 'tableCell', 'mdxJsxFlowElement']);

// Treat code as literal text. Skip all executable MDX constructs rather than
// evaluating them or indexing JavaScript implementation details.
function textOf(node: Node): string {
  if (node.type === 'mdxjsEsm' || node.type.endsWith('Expression') ||
      ['html', 'definition', 'yaml', 'toml'].includes(node.type)) return '';
  if (node.type === 'code') return '\n' + (node.value ?? '') + '\n';
  if (node.type === 'text' || node.type === 'inlineCode') return node.value ?? '';
  if (node.type === 'image' || node.type === 'imageReference') return node.alt ?? '';
  const children = (node.children ?? []).map(textOf);
  return children.join(BLOCKS.has(node.type) ? '\n' : '');
}

function frontmatter(src: string, key: string): string {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(src);
  return (fm?.[1].match(new RegExp('^' + key + ':\\s*(.+)$', 'm'))?.[1] ?? '')
    .trim().replace(/^['"]|['"]$/g, '');
}

export function knowledgePage(src: string, path: string) {
  const tree = fromMarkdown(stripFrontmatter(src), {
    extensions: [mdxjs()], mdastExtensions: [mdxFromMarkdown()],
  }) as Node;
  const heading = tree.children?.find(n => n.type === 'heading');
  const title = frontmatter(src, 'title') || (heading && textOf(heading).trim()) || path;
  const description = frontmatter(src, 'description');
  const content = textOf(tree).replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() || description || title;
  if (content.length > 65_536 || title.length > 512 || description.length > 4096)
    throw Error('Documentation page exceeds knowledge limits: ' + path);
  return { path, title, description, category: path.split('/')[1] || 'overview', content };
}

export async function generateKnowledge(config: NextraSeoConfig): Promise<void> {
  const routes = await discoverRoutes(config);
  const origin = new URL(config.baseUrl);
  if (origin.protocol !== 'https:' || origin.pathname !== '/' || origin.search || origin.hash)
    throw Error('Knowledge index requires a canonical HTTPS root origin');
  if (!routes.length || routes.length > 2000) throw Error('Unexpected knowledge route count');
  const pages = [];
  for (const r of routes) {
    try {
      pages.push(knowledgePage(await readFile(r.file, 'utf8'), r.path));
    } catch (e) {
      throw Error('Knowledge extraction failed: ' + r.path, { cause: e });
    }
  }
  const raw = JSON.stringify({ schema: 1, origin: origin.origin, pages }) + '\n';
  if (Buffer.byteLength(raw) > 8 * 1024 * 1024) throw Error('Knowledge index too large');
  await writeFile(join(config.outputDir ?? 'public', 'docs-index.json'), raw);
  console.log('Knowledge index:', pages.length, 'pages,', Buffer.byteLength(raw), 'bytes');
}
