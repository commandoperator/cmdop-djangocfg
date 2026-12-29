import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { FinderTree } from '../Tree';

import { FINDER_INITIAL, useFinderStore, type FsItem } from './_fixtures';
import { pick, spot } from './_fixtures/drag';

const FinderFsTree = FinderTree<FsItem>;

const meta = {
  title: 'Widgets/Data/Tree/Finder',
  tags: ['autodocs'],
  parameters: { layout: 'centered' },
  component: FinderFsTree,
  args: {
    data: FINDER_INITIAL,
    getItemName: (node) => node.data.name,
  },
} satisfies Meta<typeof FinderFsTree>;
export default meta;

type Story = StoryObj<typeof meta>;

function FinderHost() {
  const { tree, adapter } = useFinderStore(FINDER_INITIAL);
  return (
    <div className="h-[28rem] w-80 rounded-md border bg-card">
      <FinderTree<FsItem>
        data={tree}
        getItemName={(n) => n.data.name}
        adapter={adapter}
      />
    </div>
  );
}

export const Finder: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Full Finder/Explorer preset: multi-select with shift/⌘ ranges, ' +
          'double-click activation, inline rename (F2 — auto-selects base ' +
          'without extension), Finder hotkeys (⌘⌫ ⌘D ⌘N ⌘⇧N ⌘C ⌘X ⌘V), ' +
          'cut/copy/paste with dimmed cut state, drag-and-drop reorder + ' +
          'move-into-folder, and a right-click "empty area" menu for ' +
          '`New file` / `New folder` / `Paste` at the root.\n\n' +
          'CRUD is wired through a tiny in-memory adapter — production ' +
          'hosts would point it at a backend (REST / WS / Wails → Go).',
      },
    },
  },
  render: () => <FinderHost />,
};

const TREE = [
  { id: 'docs', data: { name: 'docs' }, isFolder: true, children: [] },
  { id: 'a', data: { name: 'a.md' } },
  { id: 'b', data: { name: 'b.md' } },
];
const move = fn(async () => undefined);
const row = (root: HTMLElement, id: string) => root.querySelector(`[data-tree-row][data-id="${id}"]`)!;

/** A drag drops into a folder, between rows and on the empty ground below (the root); Escape moves nothing. */
export const Drag: Story = {
  tags: ['contract'],
  render: () => (
    <div className="h-80 w-80 rounded-md border bg-card">
      <FinderTree<{ name: string }> data={TREE} getItemName={(n) => n.data.name} adapter={{ move }} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const moved = () => move.mock.calls.map((call) => { const [nodes, target, position] = call as unknown as [{ id: string }[], { id: string } | null, string]; return [nodes[0]?.id, target?.id ?? null, position]; });
    move.mockClear();
    const into = await pick(row(canvasElement, 'b'));
    await into.to(spot(row(canvasElement, 'docs'), 0.5));
    await expect(row(canvasElement, 'b')).toHaveAttribute('data-dragging', 'true');
    await expect(row(canvasElement, 'b')).toHaveAttribute('role', 'treeitem');
    await into.drop();
    const before = await pick(row(canvasElement, 'b'));
    await before.to(spot(row(canvasElement, 'a'), 0.2));
    await before.drop();
    const given = await pick(row(canvasElement, 'a'));
    await given.to(spot(row(canvasElement, 'docs'), 0.5));
    await given.cancel();
    await given.drop();
    const root = await pick(row(canvasElement, 'a'));
    await root.to(canvasElement.querySelector('[data-tree-empty-area]')!);
    await root.drop();
    await expect(moved()).toEqual([['b', 'docs', 'inside'], ['b', 'a', 'before'], ['a', null, 'inside']]);
    await waitFor(() => expect(canvasElement.querySelector('[data-dragging]')).toBeNull());
  },
};
