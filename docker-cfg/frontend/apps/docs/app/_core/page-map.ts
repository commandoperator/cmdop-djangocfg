import type { PageMapItem } from 'nextra';

/** What the theme reads of a page's front matter in the menu. That the key is there at all marks a page. */
const READ = ['theme', 'asIndexPage', 'display'];

/**
 * The menu goes to the browser with every page. Nextra puts the whole front matter of all pages into it: descriptions, file paths, dates. Nobody sees
 * them there, and they were 100 KB of each page (found by `page-payload.py` of the shared practice).
 */
export function menuOnly(items: PageMapItem[]): PageMapItem[] {
  return items.map((item) => {
    if ('children' in item) return { ...item, children: menuOnly(item.children) };
    if (!('frontMatter' in item) || !item.frontMatter) return item;
    return { ...item, frontMatter: Object.fromEntries(Object.entries(item.frontMatter).filter(([name]) => READ.includes(name))) };
  });
}
