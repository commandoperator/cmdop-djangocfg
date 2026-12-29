'use client';

import { useEffect, useCallback, useRef, type RefObject } from 'react';
import { logger } from '../utils/logger';

export interface ClipboardPasteOptions {
  /** Whether paste is enabled */
  enabled?: boolean;
  /** Accept only these MIME type prefixes, e.g. ['image'] */
  acceptTypes?: string[];
  /** The same as a question about one MIME type (empty when unknown); wins over `acceptTypes`. */
  accepts?: (type: string) => boolean;
  /** Max file size in bytes (optional) */
  maxBytes?: number;
  /** Called with resolved File objects from clipboard */
  onFiles: (files: File[]) => void;
  /** Called when paste happened but no suitable content found */
  onNoMatch?: () => void;
}

/** What a paste holds for us: files that are there already, or an address to fetch. */
type Pasted = { files: File[] } | { url: string };

/**
 * Reads the clipboard at once: the browser takes `preventDefault()` only while the event runs, and empties the clipboard after it.
 *
 *  1. Native file(s) copied from OS (e.g. Finder, Explorer)
 *  2. Screenshots (PrintScreen / Cmd+Shift+4) — come as image/png blob
 *  3. Images copied from browser ("Copy Image") — image/* blob
 *  4. Base64 data: URI in clipboard text  (data:image/png;base64,…)
 *  5. Remote file URL in clipboard text  (https://…/img.jpg)
 *  6. HTML with <img src="…"> — extracts first src and treats as case 4/5
 */
export function readPaste(cd: DataTransfer, accepts: (type: string) => boolean, maxBytes: number | undefined): Pasted | null {
  const fits = (file: File) => {
    if (!accepts(file.type)) return false;
    if (!maxBytes || file.size <= maxBytes) return true;
    logger.warn(`Clipboard file "${file.name}" exceeds size limit`);
    return false;
  };

  const files = Array.from(cd.items)
    .map((item) => (item.kind === 'file' ? item.getAsFile() : null))
    .filter((file): file is File => file !== null && fits(file));
  if (files.length > 0) return { files };

  const source = extractImgSrc(cd.getData('text/html')) || cd.getData('text/plain').trim();
  if (source.startsWith('data:')) {
    const file = dataUriToFile(source);
    return file && fits(file) ? { files: [file] } : null;
  }
  // Only an address that names a kind of file we take: any other link is a page, and nobody asked to fetch it.
  const type = /^https?:\/\//i.test(source) ? guessMimeFromUrl(source) : undefined;
  return type && accepts(type) ? { url: source } : null;
}

async function fetchPasted(url: string, accepts: (type: string) => boolean, maxBytes: number | undefined): Promise<File[]> {
  try {
    const file = await fetchUrlAsFile(url);
    return file && accepts(file.type) && (!maxBytes || file.size <= maxBytes) ? [file] : [];
  } catch (err) {
    logger.warn('Failed to fetch pasted URL', { error: err instanceof Error ? err.message : String(err) });
    return [];
  }
}

// ── helpers ──────────────────────────────────────────────────────────────────

function matchesAccept(mimeType: string, acceptTypes: string[]): boolean {
  if (!acceptTypes.length) return true;
  return acceptTypes.some((accept) => {
    if (accept.endsWith('/*')) return mimeType.startsWith(accept.slice(0, -1));
    return mimeType === accept || mimeType.startsWith(accept + '/');
  });
}

function extractImgSrc(html: string): string | null {
  if (!html) return null;
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  return match?.[1] ?? null;
}

function dataUriToFile(dataUri: string): File | null {
  try {
    const [header, base64] = dataUri.split(',');
    if (header === undefined || base64 === undefined) return null;
    const mimeMatch = header.match(/data:([^;]+)/);
    if (!mimeMatch) return null;
    const mime = mimeMatch[1];
    if (mime === undefined) return null;
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const ext = mime.split('/')[1]?.split('+')[0] ?? 'bin';
    return new File([bytes], `paste.${ext}`, { type: mime });
  } catch {
    return null;
  }
}

function guessMimeFromUrl(url: string): string | undefined {
  const ext = url.split('?')[0]?.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
    gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
    avif: 'image/avif', mp4: 'video/mp4', webm: 'video/webm',
    mp3: 'audio/mpeg', wav: 'audio/wav', pdf: 'application/pdf',
  };
  return map[ext];
}

async function fetchUrlAsFile(url: string): Promise<File | null> {
  const resp = await fetch(url);
  if (!resp.ok) return null;
  const blob = await resp.blob();
  const ext = url.split('?')[0]?.split('.').pop()?.toLowerCase() ?? 'bin';
  const name = url.split('/').pop()?.split('?')[0] ?? `paste.${ext}`;
  return new File([blob], name, { type: blob.type || guessMimeFromUrl(url) || 'application/octet-stream' });
}

// ── hook ─────────────────────────────────────────────────────────────────────

/**
 * Listens for paste events (Ctrl+V / Cmd+V) on the given element or
 * globally on `document` and resolves clipboard content into File objects.
 *
 * Supports: native files, screenshots, copied images, base64 URIs, remote URLs.
 */
export function useClipboardPaste(
  options: ClipboardPasteOptions,
  elementRef?: RefObject<HTMLElement | null>,
) {
  const {
    enabled = true,
    acceptTypes = ['image'],
    accepts = (type) => matchesAccept(type, acceptTypes),
    maxBytes,
    onFiles,
    onNoMatch,
  } = options;

  // Keep stable refs so we don't re-bind the listener on every render
  const onFilesRef = useRef(onFiles);
  const onNoMatchRef = useRef(onNoMatch);
  const acceptsRef = useRef(accepts);
  acceptsRef.current = accepts;
  onFilesRef.current = onFiles;
  onNoMatchRef.current = onNoMatch;

  const handlePaste = useCallback(
    async (e: Event) => {
      if (e.defaultPrevented) return; // another place on the page took it
      const cd = (e as ClipboardEvent).clipboardData;
      if (!cd) return;
      const target = e.target as HTMLElement;
      const isTextTarget =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target.isContentEditable;

      // If pasting into a text field/editor, only proceed if clipboard has a
      // file/blob but NO meaningful text — so we don't hijack mixed content
      // (e.g. Word copy which has both image and text in clipboard)
      if (isTextTarget) {
        const items = Array.from(cd.items);
        const hasFile = items.some((i) => i.kind === 'file');
        const hasText = cd.getData('text/plain').trim().length > 0;
        // Only intercept if there's a file and no accompanying text
        if (!hasFile || hasText) return;
      }

      const pasted = readPaste(cd, acceptsRef.current, maxBytes);
      if (pasted) e.preventDefault();
      const files = !pasted ? [] : 'files' in pasted ? pasted.files : await fetchPasted(pasted.url, acceptsRef.current, maxBytes);
      if (files.length > 0) {
        onFilesRef.current(files);
      } else {
        onNoMatchRef.current?.();
      }
    },
    [maxBytes],
  );

  useEffect(() => {
    if (!enabled) return;
    const target: EventTarget = elementRef?.current ?? document;
    target.addEventListener('paste', handlePaste);
    return () => target.removeEventListener('paste', handlePaste);
  }, [enabled, elementRef, handlePaste]);
}
