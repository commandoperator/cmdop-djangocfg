'use client';

import { DragOverlay } from '@dnd-kit/react';

import { useKanbanContext } from '../context/KanbanContext';
import { KanbanCardBody } from './KanbanCardBody';

/**
 * Optional, inside `<KanbanProvider>`: draws the card under the pointer apart from the list, for a board whose columns clip what leaves them.
 * Without it the card itself follows the pointer.
 */
export function KanbanDragOverlay() {
  const { columns } = useKanbanContext();
  return (
    <DragOverlay dropAnimation={null}>
      {(source) => {
        const column = columns.find((c) => c.cards.some((card) => card.id === source.id));
        const card = column?.cards.find((c) => c.id === source.id);
        return column && card ? (
          <div data-slot="kanban-drag-overlay" className="rounded-sm border border-border bg-background p-3 shadow-lg">
            <KanbanCardBody card={card} columnId={column.id} />
          </div>
        ) : null;
      }}
    </DragOverlay>
  );
}
KanbanDragOverlay.displayName = 'KanbanDragOverlay';
