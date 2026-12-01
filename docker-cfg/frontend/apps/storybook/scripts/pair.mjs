#!/usr/bin/env node
// Renders a story at desktop width next to its design references as one image,
// so a page is reviewed against the reference, not from memory.
//
//   node scripts/pair.mjs --story <story-id> --ref <file|url> [--ref ...]
//        [--out pair.png] [--url http://127.0.0.1:6017] [--width 1440]
//
// The Storybook dev server must be running. References are images (png, jpg,
// webp, svg) on disk or at a URL; they are shown left, the story right.
import { readFile, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const { values } = parseArgs({
  options: {
    story: { type: 'string' },
    ref: { type: 'string', multiple: true, default: [] },
    out: { type: 'string', default: 'pair.png' },
    url: { type: 'string', default: 'http://127.0.0.1:6017' },
    width: { type: 'string', default: '1440' },
  },
});

if (!values.story) {
  console.error('usage: pair.mjs --story <story-id> --ref <file|url> [--out pair.png]');
  process.exit(2);
}

const width = Number(values.width);
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

async function toSrc(ref) {
  if (/^https?:\/\//.test(ref)) return ref;
  const mime = MIME[extname(ref).toLowerCase()] ?? 'application/octet-stream';
  return `data:${mime};base64,${(await readFile(resolve(ref))).toString('base64')}`;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const storyUrl = `${values.url.replace(/\/$/, '')}/iframe.html?id=${encodeURIComponent(values.story)}&viewMode=story`;
  await page.goto(storyUrl, { waitUntil: 'networkidle' });
  // A theme provider may render a <script> first, which is never visible: wait for the first rendered element.
  await page.waitForSelector('#storybook-root > :not(script)', { timeout: 30_000 });
  const shot = (await page.screenshot({ fullPage: true })).toString('base64');

  const refs = await Promise.all(values.ref.map(toSrc));
  const column = (src, label) =>
    `<figure><figcaption>${label}</figcaption><img src="${src}"></figure>`;
  const html = `<!doctype html><html><body style="margin:0;background:#fff;font:14px system-ui">
    <style>main{display:flex;gap:24px;padding:24px;align-items:flex-start}
    figure{margin:0;width:${width}px}img{width:100%;display:block;border:1px solid #ddd}
    figcaption{padding:0 0 8px;color:#555}</style>
    <main>${refs.map((src, i) => column(src, `reference ${i + 1}: ${values.ref[i]}`)).join('')}
    ${column(`data:image/png;base64,${shot}`, `story: ${values.story}`)}</main></body></html>`;

  const sheet = await browser.newPage({ viewport: { width: (width + 24) * (refs.length + 1) + 24, height: 900 } });
  await sheet.setContent(html, { waitUntil: 'load' });
  await writeFile(values.out, await sheet.screenshot({ fullPage: true }));
  console.log(`wrote ${values.out}`);
} finally {
  await browser.close();
}
