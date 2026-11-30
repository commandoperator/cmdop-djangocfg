import { DOCS_BASE_URL, DEFAULT_TIMEOUT, DOCS_INDEX_PATH } from './constants';
import type { SearchOptions, SearchResult } from './types';

const MAX_BYTES = 8 * 1024 * 1024;
const STOP = new Set(['a', 'an', 'the', 'to', 'of', 'for', 'in', 'is', 'how', 'what', 'do', 'i', 'and', 'with', 'on']);

export interface KnowledgePage {
  path: string;
  title: string;
  description: string;
  category: string;
  content: string;
}

export interface KnowledgeIndex {
  schema: 1;
  origin: string;
  pages: KnowledgePage[];
}

export function validateIndex(value: unknown): KnowledgeIndex {
  if (!value || typeof value !== 'object') throw Error('Invalid documentation index');
  const i = value as KnowledgeIndex;
  if (i.schema !== 1 || i.origin !== DOCS_BASE_URL || !Array.isArray(i.pages) ||
      !i.pages.length || i.pages.length > 2000) throw Error('Invalid documentation index identity');
  const seen = new Set<string>();
  for (const p of i.pages) {
    if (!p || typeof p.path !== 'string' || !/^\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*)?$/.test(p.path) ||
        seen.has(p.path) || typeof p.title !== 'string' || !p.title.trim() || p.title.length > 512 ||
        typeof p.description !== 'string' || p.description.length > 4096 ||
        p.category !== (p.path.split('/')[1] || 'overview') ||
        typeof p.content !== 'string' || !p.content.trim() || p.content.length > 65_536)
      throw Error('Invalid documentation index page');
    seen.add(p.path);
  }
  return i;
}

export async function fetchKnowledge(base: string, timeout = DEFAULT_TIMEOUT): Promise<KnowledgeIndex> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(base + DOCS_INDEX_PATH, {
      headers: { Accept: 'application/json' }, redirect: 'error', signal: controller.signal,
    });
    if (!response.ok) throw Error('Documentation index HTTP ' + response.status);
    if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '') || !response.body)
      throw Error('Expected static documentation JSON index');
    const length = Number(response.headers.get('content-length') ?? '0');
    if (length > MAX_BYTES) throw Error('Documentation index too large');
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let size = 0, text = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) throw Error('Documentation index too large');
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    return validateIndex(JSON.parse(text));
  } finally {
    clearTimeout(timer);
  }
}

function tokens(text: string): string[] {
  return (text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? []);
}

export function searchKnowledge(index: KnowledgeIndex, query: string, options: SearchOptions = {}): SearchResult[] {
  if (query.length > 512) throw Error('Documentation query too long');
  const words = [...new Set(tokens(query).filter(w => !STOP.has(w)))].slice(0, 24);
  const limit = options.limit ?? 5;
  if (!Number.isInteger(limit) || limit < 1 || limit > 25) throw Error('Search limit must be 1–25');
  if (!words.length) return [];
  const ranked = [];
  for (const p of index.pages) {
    if (options.category && p.category !== options.category) continue;
    const title = new Set(tokens(p.title + ' ' + p.path));
    const desc = new Set(tokens(p.description));
    const body = new Set(tokens(p.content));
    let score = 0, matched = 0;
    for (const word of words) {
      const weight = (title.has(word) ? 8 : 0) + (desc.has(word) ? 4 : 0) + (body.has(word) ? 1 : 0);
      score += weight;
      if (weight) matched++;
    }
    if (!matched) continue;
    // A result containing all requested terms outranks partial matches.
    if (matched === words.length) score += words.length * 6;
    ranked.push({ p, score, matched });
  }
  ranked.sort((a, b) => b.matched - a.matched || b.score - a.score || a.p.path.localeCompare(b.p.path));
  return ranked.slice(0, limit).map(({ p, score }) => {
    const lower = p.content.toLowerCase();
    const hits = words.map(w => lower.indexOf(w)).filter(n => n >= 0);
    const start = hits.length ? Math.max(0, Math.min(...hits) - 160) : 0;
    const excerpt = p.content.slice(start, start + 1800).trim();
    return {
      title: p.title, url: index.origin + (p.path === '/' ? '/' : p.path),
      category: p.category, score, content: (start ? '…' : '') + excerpt +
        (start + 1800 < p.content.length ? '…' : ''),
    };
  });
}
