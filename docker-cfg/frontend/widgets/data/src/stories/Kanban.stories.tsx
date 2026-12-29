import { useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge } from '@djangocfg/ui-core/components';
import {
  Kanban,
  type KanbanColumnType,
  type KanbanCardId,
  type KanbanColumnId,
} from '../Kanban';

import { pick, spot } from './_fixtures/drag';

const BOARD: KanbanColumnType[] = [
  {
    id: 'backlog',
    title: 'Backlog',
    cards: [
      { id: 't-1', title: 'Audit auth flow', description: 'Map every redirect after login.' },
      { id: 't-2', title: 'Spike: edge caching', description: 'Compare Vercel vs Cloudflare.' },
      { id: 't-3', title: 'Triage flaky tests' },
    ],
  },
  {
    id: 'in-progress',
    title: 'In progress',
    cards: [
      { id: 't-4', title: 'Migrate billing webhooks', description: 'Stripe → internal queue.' },
      { id: 't-5', title: 'DataGrid keyboard nav' },
    ],
  },
  {
    id: 'done',
    title: 'Done',
    cards: [
      { id: 't-6', title: 'Ship dark mode tokens', description: 'Semantic palette landed.' },
      { id: 't-7', title: 'Storybook 8 upgrade' },
    ],
  },
];

const meta = {
  title: 'Widgets/Data/Kanban',
  component: Kanban,
  tags: ['autodocs'],
  args: { columns: BOARD },
  render: (args) => (
    <div className="mx-auto max-w-5xl p-6">
      <Kanban {...args} />
    </div>
  ),
} satisfies Meta<typeof Kanban>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Three-column task board. Drag a card across columns to reorder/move. */
export const Default: Story = {};

/** Controlled board: `onMoveCard` / `onReorderCard` mutate local state so moves persist. */
export const Controlled: Story = {
  render: function ControlledKanban(args) {
    const [columns, setColumns] = useState<KanbanColumnType[]>(args.columns);

    const moveCard = (
      cardId: KanbanCardId,
      fromColumnId: KanbanColumnId,
      toColumnId: KanbanColumnId,
      toIndex: number,
    ) => {
      setColumns((cols) => {
        const card = cols
          .find((c) => c.id === fromColumnId)
          ?.cards.find((cd) => cd.id === cardId);
        if (!card) return cols;
        return cols.map((col) => {
          if (col.id === fromColumnId) {
            return { ...col, cards: col.cards.filter((cd) => cd.id !== cardId) };
          }
          if (col.id === toColumnId) {
            const next = [...col.cards];
            next.splice(toIndex, 0, card);
            return { ...col, cards: next };
          }
          return col;
        });
      });
    };

    const reorderCard = (columnId: KanbanColumnId, cardId: KanbanCardId, toIndex: number) => {
      setColumns((cols) =>
        cols.map((col) => {
          if (col.id !== columnId) return col;
          const from = col.cards.findIndex((cd) => cd.id === cardId);
          if (from === -1) return col;
          const next = [...col.cards];
          const [card] = next.splice(from, 1);
          if (!card) return col;
          next.splice(toIndex, 0, card);
          return { ...col, cards: next };
        }),
      );
    };

    return (
      <div className="mx-auto max-w-5xl p-6">
        <Kanban {...args} columns={columns} onMoveCard={moveCard} onReorderCard={reorderCard} />
      </div>
    );
  },
};

/** Custom card + column-header renderers using `meta` and semantic tokens. */
const TEMPLATED_BOARD: KanbanColumnType[] = BOARD.map((col) => ({
  ...col,
  cards: col.cards.map((card, i) => ({
    ...card,
    meta: { priority: i === 0 ? 'high' : 'normal', points: (i + 1) * 2 },
  })),
}));

export const CustomTemplates: Story = {
  args: {
    columns: TEMPLATED_BOARD,
    renderColumnHeader: (column) => (
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-foreground">{column.title}</span>
        <Badge variant="secondary">{column.cards.length}</Badge>
      </div>
    ),
    renderCard: (card) => {
      const priority = (card.meta?.priority as string) ?? 'normal';
      const points = (card.meta?.points as number) ?? 0;
      return (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-medium text-foreground">{card.title}</h4>
            <Badge variant={priority === 'high' ? 'destructive' : 'outline'}>{priority}</Badge>
          </div>
          {card.description && <p className="text-xs text-muted-foreground">{card.description}</p>}
          <p className="text-xs text-muted-foreground">{points} pts</p>
        </div>
      );
    },
  },
};

/** Loading state and an empty column message. */
export const States: Story = {
  args: {
    columns: [
      { id: 'todo', title: 'To do', cards: [{ id: 'a', title: 'Write the RFC' }] },
      { id: 'empty', title: 'Review', cards: [] },
    ],
    emptyColumnMessage: 'Nothing to review yet',
  },
  render: (args) => (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <Kanban {...args} />
      <div className="h-[200px]">
        <Kanban columns={BOARD} loading />
      </div>
    </div>
  ),
};

const card = (root: HTMLElement, id: string) => root.querySelector(`[data-slot="kanban-card"][data-id="${id}"]:not([data-dnd-placeholder])`)!;
const ids = (root: HTMLElement, column: string) =>
  [...root.querySelectorAll<HTMLElement>(`[data-slot="kanban-column"][data-column-id="${column}"] [data-slot="kanban-card"]:not([data-dnd-placeholder])`)].map((el) => el.dataset.id);

/** The host hears of a move once, at the drop. Meanwhile a line shows the place and nothing else moves. */
export const DragToAnotherColumn: Story = {
  tags: ['contract'],
  args: { onMoveCard: fn(), onReorderCard: fn() },
  play: async ({ canvasElement, args }) => {
    const drag = await pick(card(canvasElement, 't-1'));
    await drag.to(spot(card(canvasElement, 't-4'), 0.8));
    await drag.to(spot(card(canvasElement, 't-5'), 0.2));
    await expect(card(canvasElement, 't-5')).toHaveAttribute('data-drop', 'before');
    await expect(args.onMoveCard).not.toHaveBeenCalled();
    await drag.drop();
    await expect(args.onMoveCard).toHaveBeenCalledTimes(1);
    await expect(args.onMoveCard).toHaveBeenCalledWith('t-1', 'backlog', 'in-progress', 1);
    await expect(args.onReorderCard).not.toHaveBeenCalled();
    await waitFor(() => expect(ids(canvasElement, 'in-progress')).toEqual(['t-4', 't-1', 't-5']));
    await expect(ids(canvasElement, 'backlog')).toEqual(['t-2', 't-3']);
    await expect(canvasElement.querySelector('[data-dnd-placeholder], [data-drop]')).toBeNull();
  },
};

/** Within a column; the same place and Escape are no move. */
export const DragWithinAColumn: Story = {
  tags: ['contract'],
  args: { onMoveCard: fn(), onReorderCard: fn() },
  play: async ({ canvasElement, args }) => {
    const back = await pick(card(canvasElement, 't-1'));
    await back.to(spot(card(canvasElement, 't-2'), 0.2));
    await back.drop();
    await expect(args.onReorderCard).not.toHaveBeenCalled();
    const given = await pick(card(canvasElement, 't-1'));
    await given.to(card(canvasElement, 't-6'));
    await given.cancel();
    await given.drop();
    await expect(args.onMoveCard).not.toHaveBeenCalled();
    const drag = await pick(card(canvasElement, 't-1'));
    await drag.to(spot(card(canvasElement, 't-3'), 0.9));
    await drag.drop();
    await expect(args.onReorderCard).toHaveBeenCalledTimes(1);
    await expect(args.onReorderCard).toHaveBeenCalledWith('backlog', 't-1', 2);
    await waitFor(() => expect(ids(canvasElement, 'backlog')).toEqual(['t-2', 't-3', 't-1']));
  },
};

/** A finger holds first: a swipe scrolls and moves nothing. */
export const Touch: Story = {
  tags: ['contract'],
  args: { onMoveCard: fn() },
  play: async ({ canvasElement, args }) => {
    const swipe = await pick(card(canvasElement, 't-1'), 'touch');
    await swipe.to(card(canvasElement, 't-4'));
    await swipe.drop();
    await expect(args.onMoveCard).not.toHaveBeenCalled();
    const held = await pick(card(canvasElement, 't-1'), 'touch');
    await new Promise((resolve) => setTimeout(resolve, 600));
    await held.to(card(canvasElement, 't-6'));
    await held.drop();
    await expect(args.onMoveCard).toHaveBeenCalledTimes(1);
  },
};

/** Without a pointer: the menu of a card. A column that refuses a card is not in it. */
export const KeyboardMenu: Story = {
  tags: ['contract'],
  args: { onMoveCard: fn(), onReorderCard: fn(), canMoveCard: (_card, _from, to) => to !== 'done', labels: { moveTo: 'Send to' } },
  play: async ({ canvasElement, args }) => {
    const open = async (id: string) => {
      within(card(canvasElement, id) as HTMLElement).getByRole('button', { name: 'Move card' }).focus();
      await userEvent.keyboard('{Enter}');
      return within(await screen.findByRole('menu'));
    };
    const menu = await open('t-2');
    await waitFor(() => expect(menu.getByText('Send to')).toBeVisible());
    await expect(menu.getAllByRole('menuitem').map((el) => el.textContent)).toEqual(['Move up', 'Move down', 'In progress']);
    await userEvent.click(menu.getByRole('menuitem', { name: 'Move up' }));
    await expect(args.onReorderCard).toHaveBeenCalledWith('backlog', 't-2', 0);
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await userEvent.click((await open('t-2')).getByRole('menuitem', { name: 'In progress' }));
    await expect(args.onMoveCard).toHaveBeenCalledWith('t-2', 'backlog', 'in-progress', 2);
    // Nor by pointer.
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    const refused = await pick(card(canvasElement, 't-1'));
    await refused.to(card(canvasElement, 't-6'));
    await refused.drop();
    await expect(args.onMoveCard).toHaveBeenCalledTimes(1);
  },
};

/** A link in a card opens on a click and drags with the card; a button keeps its press. */
const pressed = fn();
const followed = fn();
export const ControlsInACard: Story = {
  tags: ['contract'],
  args: {
    onMoveCard: fn(),
    renderCard: (item) => (
      <div className="space-y-2">
        <a href="#card" className="text-sm font-medium underline" onClick={(event) => { event.preventDefault(); followed(); }}>{item.title}</a>
        <button type="button" className="block text-xs underline" onClick={pressed}>Assign {item.id}</button>
      </div>
    ),
  },
  play: async ({ canvasElement, args }) => {
    pressed.mockClear();
    followed.mockClear();
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'Audit auth flow' }));
    await expect(followed).toHaveBeenCalledTimes(1);
    await userEvent.click(canvas.getByRole('button', { name: 'Assign t-1' }));
    await expect(pressed).toHaveBeenCalledTimes(1);
    const button = await pick(canvas.getByRole('button', { name: 'Assign t-1' }));
    await button.to(card(canvasElement, 't-6'));
    await button.drop();
    await expect(args.onMoveCard).not.toHaveBeenCalled();
    const link = await pick(canvas.getByRole('link', { name: 'Audit auth flow' }));
    await link.to(card(canvasElement, 't-6'));
    await link.drop();
    await expect(args.onMoveCard).toHaveBeenCalledTimes(1);
  },
};
