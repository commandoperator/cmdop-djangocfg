'use client';

import { useDroppable } from '@dnd-kit/react';
import { cn } from '@djangocfg/ui-core/lib';
import { ScrollArea } from '@djangocfg/ui-core/components';

import type { KanbanColumn as KanbanColumnType } from '../types';
import { useKanbanContext } from '../context/KanbanContext';
import { KanbanCard } from './KanbanCard';

interface KanbanColumnProps {
  column: KanbanColumnType;
}

export function KanbanColumn({ column }: KanbanColumnProps) {
  const { renderColumnHeader, emptyColumnMessage, dragState, accepts } = useKanbanContext();
  const { activeCardId, activeColumnId, overColumnId, overIndex } = dragState;
  const refused = activeCardId !== null && !accepts(activeCardId, column.id);
  const { ref } = useDroppable({ id: column.id, disabled: refused });

  // The line that shows where the card lands; none where the card stands already.
  const staying = column.cards.filter((card) => card.id !== activeCardId);
  const from = column.cards.findIndex((card) => card.id === activeCardId);
  const at = overColumnId === column.id && overIndex !== from ? overIndex : null;
  const before = at === null ? undefined : staying[at]?.id;
  const after = at !== null && at >= staying.length ? staying.at(-1)?.id : undefined;

  return (
    <div
      ref={ref}
      data-slot="kanban-column"
      data-column-id={column.id}
      data-over={overColumnId === column.id ? '' : undefined}
      data-refused={refused ? '' : undefined}
      className={cn(
        'flex w-72 shrink-0 flex-col rounded-sm border border-border bg-muted/30',
        activeCardId !== null && !refused && activeColumnId !== column.id && 'outline-dashed outline-1 outline-ring',
        overColumnId === column.id && 'ring-2 ring-ring/50'
      )}
    >
      <div className="border-b border-border bg-muted/50 px-3 py-2">
        {renderColumnHeader ? (
          renderColumnHeader(column)
        ) : (
          <h3 className="text-sm font-semibold text-foreground">{column.title}</h3>
        )}
        <span className="text-xs text-muted-foreground">{column.cards.length} cards</span>
      </div>
      <ScrollArea className="min-h-0 flex-1" viewportClassName="p-2">
        <div className="flex flex-col gap-2">
          {column.cards.length === 0 ? (
            <div className="py-4 text-center text-sm text-muted-foreground">{emptyColumnMessage}</div>
          ) : (
            column.cards.map((card, index) => (
              <KanbanCard
                key={card.id}
                card={card}
                columnId={column.id}
                index={index}
                drop={card.id === before ? 'before' : card.id === after ? 'after' : undefined}
              />
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
KanbanColumn.displayName = 'KanbanColumn';
