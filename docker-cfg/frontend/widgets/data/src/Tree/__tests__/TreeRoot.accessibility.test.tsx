// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';

import { TreeRoot } from '../TreeRoot';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('TreeRoot empty semantics', () => {
  const mounted: Array<ReturnType<typeof createRoot>> = [];

  afterEach(() => {
    act(() => mounted.splice(0).forEach((root) => root.unmount()));
  });

  it('announces the empty state without exposing an invalid empty tree', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    mounted.push(root);

    act(() => {
      root.render(
        <TreeRoot<{ name: string }>
          data={[]}
          getItemName={(node) => node.data.name}
        />,
      );
    });

    expect(container.querySelector('[role="tree"]')).toBeNull();
    expect(container.querySelector('[data-tree-root]')?.hasAttribute('tabindex')).toBe(false);
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Nothing to show');
  });
});

describe('TreeRow keeps its tree semantics while drag is enabled', () => {
  const mounted: Array<ReturnType<typeof createRoot>> = [];

  afterEach(() => {
    act(() => mounted.splice(0).forEach((root) => root.unmount()));
  });

  /**
   * The library's Accessibility plugin writes a button's role and a tab stop onto
   * each draggable element. On a row that overwrites `role="treeitem"` and the
   * roving tabindex: the tree announces as a list of buttons and every row becomes
   * a tab stop. `dragOptions` leaves the plugin out; the symptom is only audible.
   */
  it('does not let dnd-kit overwrite role or tabindex', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    mounted.push(root);

    act(() => {
      root.render(
        <TreeRoot<{ name: string }>
          data={[{ id: 'a', data: { name: 'a' } }]}
          getItemName={(node) => node.data.name}
          enableDnD
          adapter={{ move: async () => {} }}
        />,
      );
    });

    const row = container.querySelector('[data-tree-row]');
    expect(row).not.toBeNull();
    expect(row?.getAttribute('role')).toBe('treeitem');
    expect(row?.getAttribute('tabindex')).toBe('-1');
    // Nor does it promise a way by keyboard that is not there: a node moves by cut and paste.
    expect(row?.hasAttribute('aria-roledescription')).toBe(false);
  });
});
