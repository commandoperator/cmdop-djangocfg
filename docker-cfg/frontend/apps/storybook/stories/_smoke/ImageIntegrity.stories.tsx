import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect } from 'storybook/test';
import { assertNoExternalImages, assertStoryImages } from '../../.storybook/preview/image-gate';

const meta = {
  title: '_smoke/ImageIntegrity',
  tags: ['!dev', 'contract'],
  parameters: { a11y: { test: 'error' }, docs: { disable: true } },
  render: () => <img src="/workbench/image-fixture.svg" alt="Workbench asset fixture" width={32} height={32} />,
} satisfies Meta;
export default meta;

export const DecodesStaticAsset: StoryObj<typeof meta> = {
  play: async ({ canvas }) => {
    const img = canvas.getByRole('img', { name: 'Workbench asset fixture' }) as HTMLImageElement;
    await img.decode();
    await expect(img.naturalWidth).toBe(32);
  },
};

export const RejectsBrokenImage: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const img = document.createElement('img');
    img.alt = 'Deliberately invalid image fixture';
    img.src = 'data:image/png;base64,YmFk';
    canvasElement.append(img);
    try {
      await img.decode().catch(() => undefined);
      await expect(img.complete).toBe(true);
      await expect(assertStoryImages('negative-image-fixture', canvasElement)).rejects.toThrow('broken or unresolved image');
    } finally { img.remove(); }
  },
};

export const RejectsExternalImage: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const img = document.createElement('img');
    img.alt = 'External image fixture';
    img.loading = 'lazy'; // never fetched: the rule judges the address, not the download
    img.src = 'https://example.com/avatar.png';
    canvasElement.append(img);
    try {
      await expect(() => assertNoExternalImages('negative-external-fixture', canvasElement)).toThrow('from another site');
    } finally { img.remove(); }
  },
};
