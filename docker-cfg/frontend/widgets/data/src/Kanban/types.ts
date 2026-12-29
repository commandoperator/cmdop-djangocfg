'use client';

import type { ReactNode } from 'react';

export type KanbanCardId = string;
export type KanbanColumnId = string;

export interface KanbanCard {
  id: KanbanCardId;
  title: ReactNode;
  description?: ReactNode;
  /** Extra metadata for custom rendering */
  meta?: Record<string, unknown>;
}

export interface KanbanColumn {
  id: KanbanColumnId;
  title: ReactNode;
  cards: KanbanCard[];
}

/** Words of the card's menu, the way to move a card without a pointer. */
export interface KanbanLabels {
  /** The menu's button, read by a screen reader. */
  move: string;
  up: string;
  down: string;
  /** Before the columns a card can go to. */
  moveTo: string;
}

export interface KanbanDragState {
  activeCardId: KanbanCardId | null;
  activeColumnId: KanbanColumnId | null;
  overColumnId: KanbanColumnId | null;
  /** Where in `overColumnId` the card would land, counted without the card itself. */
  overIndex: number | null;
}

export interface KanbanProps {
  columns: KanbanColumn[];
  /** Called once, at the drop, when a card moved to a different column */
  onMoveCard?: (cardId: KanbanCardId, fromColumnId: KanbanColumnId, toColumnId: KanbanColumnId, toIndex: number) => void;
  /** Called once, at the drop, when a card has a new place in its column */
  onReorderCard?: (columnId: KanbanColumnId, cardId: KanbanCardId, toIndex: number) => void;
  /** Custom card renderer */
  renderCard?: (card: KanbanCard, columnId: KanbanColumnId) => ReactNode;
  /** Custom column header renderer */
  renderColumnHeader?: (column: KanbanColumn) => ReactNode;
  /** Which column takes a card; a column that refuses is no target and not in the card's menu. Default: every column. */
  canMoveCard?: (card: KanbanCard, fromColumnId: KanbanColumnId, toColumnId: KanbanColumnId) => boolean;
  /** The words of the card's menu; English by default. */
  labels?: Partial<KanbanLabels>;
  /** Loading state */
  loading?: boolean;
  /** Empty column message */
  emptyColumnMessage?: ReactNode;
  className?: string;
  style?: React.CSSProperties;
}
