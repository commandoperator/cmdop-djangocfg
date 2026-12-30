// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Search, X } from 'lucide-react';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';

import { LucideIcon, type LucideIconProps } from './LucideIcon';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
});

async function draw(props: LucideIconProps) {
  const host = document.createElement('div');
  await act(async () => {
    root = createRoot(host);
    root.render(<LucideIcon {...props} />);
  });
  return host;
}

it('draws a component at once, on the server too', () => {
  expect(renderToString(<LucideIcon icon={Search} className="size-4" />)).toContain('lucide-search');
  expect(renderToString(<LucideIcon className="size-4" />)).toContain('lucide-cloud-lightning');
});

it.each(['CloudLightning', 'cloud-lightning', 'cloud_lightning'])('finds %s by its name and holds its room until then', async (icon) => {
  expect(renderToString(<LucideIcon icon={icon} className="size-4" />)).toContain('<span aria-hidden="true" class="inline-block size-4">');
  const host = await draw({ icon, className: 'size-4' });
  await vi.waitFor(() => expect(host.querySelector('svg')?.classList.contains('size-4')).toBe(true));
});

it('draws the fallback for a name that nothing has', async () => {
  const host = await draw({ icon: 'no-such-icon', fallback: X, className: 'size-4' });
  await vi.waitFor(() => expect(host.querySelector('svg.lucide-x')).not.toBeNull());
});

it('keeps the table of all names out of the page', () => {
  const source = readFileSync(join(import.meta.dirname, 'LucideIcon.tsx'), 'utf8');
  expect(source).not.toMatch(/from 'lucide-react\/dynamic'/);
});
