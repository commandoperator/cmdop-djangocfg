/**
 * What the publisher of the docs refuses in the head of a page, found before the push: two pages with one title (a search engine shows them as
 * the same page), and a head that is no YAML (`description: Two things: this and that` without quotes).
 */
import { readFile } from 'node:fs/promises';

import { parse } from 'yaml';

import { discoverRoutes } from '../core/routes.js';
import type { NextraSeoConfig } from '../core/types.js';

export interface HeadReport {
  /** Each group is the pages that share a title; case and spaces do not make another one. */
  repeated: Array<{ title: string; paths: string[] }>;
  unreadable: Array<{ path: string; reason: string }>;
}

export async function checkHeads(config: NextraSeoConfig): Promise<HeadReport> {
  const byTitle = new Map<string, { title: string; paths: string[] }>();
  const unreadable: HeadReport['unreadable'] = [];
  for (const route of await discoverRoutes(config)) {
    const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(await readFile(route.file, 'utf8'))?.[1];
    if (!front) continue;
    let head: unknown;
    try {
      head = parse(front);
    } catch (error) {
      unreadable.push({ path: route.path, reason: String(error).split('\n')[0] ?? '' });
      continue;
    }
    const title = head && typeof head === 'object' && 'title' in head ? String(head.title ?? '').trim() : '';
    if (!title) continue;
    const key = title.split(/\s+/).join(' ').toLowerCase();
    const found = byTitle.get(key) ?? { title, paths: [] };
    found.paths.push(route.path);
    byTitle.set(key, found);
  }
  return { repeated: [...byTitle.values()].filter((one) => one.paths.length > 1), unreadable };
}
