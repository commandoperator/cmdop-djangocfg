'use client';

import { DragDropProvider, type DragEndEvent, type DragMoveEvent, type DragOverEvent, type DragStartEvent } from '@dnd-kit/react';
import * as React from 'react';
import {
  createContext,
  useCallback,
  useMemo,
  useState,
} from 'react';

import { dragOptions } from '../../drag/options';
import type {
  KanbanCard,
  KanbanCardId,
  KanbanColumn,
  KanbanColumnId,
  KanbanDragState,
  KanbanLabels,
  KanbanProps,
} from '../types';

// =====================================================================
// Context value
// =====================================================================

export interface KanbanContextValue {
  columns: KanbanColumn[];
  dragState: KanbanDragState;
  /** Put a card at a place, counted without the card itself. Tells the host once; the same place is no move. */
  placeCard: (cardId: KanbanCardId, toColumnId: KanbanColumnId, toIndex: number) => void;
  accepts: (cardId: KanbanCardId, toColumnId: KanbanColumnId) => boolean;
  labels: KanbanLabels;
  moveCard: (cardId: KanbanCardId, fromColumnId: KanbanColumnId, toColumnId: KanbanColumnId, toIndex: number) => void;
  reorderCard: (columnId: KanbanColumnId, cardId: KanbanCardId, toIndex: number) => void;
  renderCard?: (card: KanbanCard, columnId: KanbanColumnId) => React.ReactNode;
  renderColumnHeader?: (column: KanbanColumn) => React.ReactNode;
  loading: boolean;
  emptyColumnMessage: React.ReactNode;
}

const LABELS: KanbanLabels = { move: 'Move card', up: 'Move up', down: 'Move down', moveTo: 'Move to' };
const IDLE: KanbanDragState = { activeCardId: null, activeColumnId: null, overColumnId: null, overIndex: null };

const KanbanContext = createContext<KanbanContextValue | null>(null);

export function useKanbanContext(): KanbanContextValue {
  const ctx = React.useContext(KanbanContext);
  if (!ctx) {
    throw new Error('useKanbanContext must be used inside <KanbanProvider>');
  }
  return ctx;
}

// =====================================================================
// Provider
// =====================================================================

const OPTIONS = dragOptions('clone');

/** The column under the pointer, and the place in it by the middles of the cards that stay. */
function landing({ target, source, position }: DragMoveEvent['operation'], to = position.current): Pick<KanbanDragState, 'overColumnId' | 'overIndex'> {
  if (!target?.element) return { overColumnId: null, overIndex: null };
  const { y } = to;
  const staying = [...target.element.querySelectorAll<HTMLElement>('[data-slot="kanban-card"]')].filter((el) => el.dataset.id !== source?.id);
  const next = staying.findIndex((el) => {
    const { top, height } = el.getBoundingClientRect();
    return y < top + height / 2;
  });
  return { overColumnId: String(target.id), overIndex: next === -1 ? staying.length : next };
}

export interface KanbanProviderProps
  extends Pick<
    KanbanProps,
    | 'columns'
    | 'onMoveCard'
    | 'onReorderCard'
    | 'renderCard'
    | 'renderColumnHeader'
    | 'canMoveCard'
    | 'labels'
    | 'loading'
    | 'emptyColumnMessage'
  > {
  children: React.ReactNode;
}

export function KanbanProvider(props: KanbanProviderProps) {
  const {
    columns: initialColumns,
    onMoveCard,
    onReorderCard,
    renderCard,
    renderColumnHeader,
    canMoveCard,
    labels: words,
    loading = false,
    emptyColumnMessage = 'No cards',
    children,
  } = props;

  const [columns, setColumns] = useState<KanbanColumn[]>(initialColumns);
  const [dragState, setDragState] = useState<KanbanDragState>(IDLE);

  // Sync with external columns prop
  React.useEffect(() => {
    setColumns(initialColumns);
  }, [initialColumns]);

  const moveCard = useCallback(
    (cardId: KanbanCardId, fromColumnId: KanbanColumnId, toColumnId: KanbanColumnId, toIndex: number) => {
      setColumns((prev) => {
        const next = prev.map((col) => ({ ...col, cards: [...col.cards] }));
        const fromCol = next.find((c) => c.id === fromColumnId);
        const toCol = next.find((c) => c.id === toColumnId);
        if (!fromCol || !toCol) return prev;

        const cardIndex = fromCol.cards.findIndex((c) => c.id === cardId);
        if (cardIndex === -1) return prev;

        const [card] = fromCol.cards.splice(cardIndex, 1);
        if (!card) return prev;
        const insertIndex = Math.min(toIndex, toCol.cards.length);
        toCol.cards.splice(insertIndex, 0, card);

        return next;
      });
      onMoveCard?.(cardId, fromColumnId, toColumnId, toIndex);
    },
    [onMoveCard],
  );

  const reorderCard = useCallback(
    (columnId: KanbanColumnId, cardId: KanbanCardId, toIndex: number) => {
      setColumns((prev) => {
        const next = prev.map((col) =>
          col.id === columnId ? { ...col, cards: [...col.cards] } : col,
        );
        const col = next.find((c) => c.id === columnId);
        if (!col) return prev;

        const fromIndex = col.cards.findIndex((c) => c.id === cardId);
        if (fromIndex === -1 || fromIndex === toIndex) return prev;

        const [card] = col.cards.splice(fromIndex, 1);
        if (!card) return prev;
        const insertIndex = Math.min(toIndex, col.cards.length);
        col.cards.splice(insertIndex, 0, card);

        return next;
      });
      onReorderCard?.(columnId, cardId, toIndex);
    },
    [onReorderCard],
  );

  const find = useCallback(
    (cardId: KanbanCardId) => {
      const column = columns.find((c) => c.cards.some((card) => card.id === cardId));
      const index = column?.cards.findIndex((card) => card.id === cardId) ?? -1;
      const card = column?.cards[index];
      return column && card ? { column, card, index } : null;
    },
    [columns],
  );

  const accepts = useCallback(
    (cardId: KanbanCardId, toColumnId: KanbanColumnId) => {
      const found = find(cardId);
      if (!found) return false;
      return found.column.id === toColumnId || (canMoveCard?.(found.card, found.column.id, toColumnId) ?? true);
    },
    [find, canMoveCard],
  );

  const placeCard = useCallback(
    (cardId: KanbanCardId, toColumnId: KanbanColumnId, toIndex: number) => {
      const found = find(cardId);
      if (!found || !accepts(cardId, toColumnId)) return;
      if (found.column.id !== toColumnId) moveCard(cardId, found.column.id, toColumnId, toIndex);
      else if (found.index !== toIndex) reorderCard(toColumnId, cardId, toIndex);
    },
    [find, accepts, moveCard, reorderCard],
  );

  const labels = useMemo<KanbanLabels>(() => ({ ...LABELS, ...words }), [words]);

  const handleDragStart = useCallback(
    ({ operation }: DragStartEvent) => {
      const found = operation.source ? find(String(operation.source.id)) : null;
      if (found) setDragState({ ...IDLE, activeCardId: found.card.id, activeColumnId: found.column.id });
    },
    [find],
  );

  const handleDragMove = useCallback((event: DragMoveEvent | DragOverEvent) => {
    // A move is told before it is made: `to` is where the pointer goes.
    const over = landing(event.operation, 'to' in event ? event.to : undefined);
    setDragState((prev) => (prev.overColumnId === over.overColumnId && prev.overIndex === over.overIndex ? prev : { ...prev, ...over }));
  }, []);

  const handleDragEnd = useCallback(
    ({ operation, canceled }: DragEndEvent) => {
      const { overColumnId, overIndex } = landing(operation);
      setDragState(IDLE);
      if (!canceled && operation.source && overColumnId !== null && overIndex !== null) placeCard(String(operation.source.id), overColumnId, overIndex);
    },
    [placeCard],
  );

  const value = useMemo<KanbanContextValue>(
    () => ({
      columns,
      dragState,
      placeCard,
      accepts,
      labels,
      moveCard,
      reorderCard,
      renderCard,
      renderColumnHeader,
      loading,
      emptyColumnMessage,
    }),
    [
      columns,
      dragState,
      placeCard,
      accepts,
      labels,
      moveCard,
      reorderCard,
      renderCard,
      renderColumnHeader,
      loading,
      emptyColumnMessage,
    ],
  );

  return (
    <KanbanContext.Provider value={value}>
      <DragDropProvider {...OPTIONS} onDragStart={handleDragStart} onDragMove={handleDragMove} onDragOver={handleDragMove} onDragEnd={handleDragEnd}>
        {children}
      </DragDropProvider>
    </KanbanContext.Provider>
  );
}
