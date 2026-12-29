'use client';

import { useDraggable } from '@dnd-kit/react';
import { cn } from '@djangocfg/ui-core/lib';

import type { KanbanCard as KanbanCardType, KanbanColumnId } from '../types';
import { useKanbanContext } from '../context/KanbanContext';
import { KanbanCardBody } from './KanbanCardBody';
import { KanbanCardMenu } from './KanbanCardMenu';

interface KanbanCardProps {
  card: KanbanCardType;
  columnId: KanbanColumnId;
  index: number;
  /** The dragged card lands before or after this one: a line shows it. */
  drop?: 'before' | 'after';
}

export function KanbanCard({ card, columnId, index, drop }: KanbanCardProps) {
  const { dragState } = useKanbanContext();
  const { ref } = useDraggable({ id: card.id });

  return (
    <div
      ref={ref}
      data-slot="kanban-card"
      data-id={card.id}
      data-column-id={columnId}
      data-active={dragState.activeCardId === card.id ? '' : undefined}
      data-drop={drop}
      // The browser's own drag of a link or a picture would take over ours.
      onDragStart={(event) => event.preventDefault()}
      className={cn(
        'group/card relative cursor-grab select-none rounded-sm border border-border bg-background p-3 shadow-sm',
        'transition-colors hover:border-primary/50',
        'data-[dnd-dragging]:cursor-grabbing data-[dnd-dragging]:shadow-lg data-[dnd-placeholder]:opacity-40',
        // In the middle of the gap between two cards.
        "data-[drop]:before:absolute data-[drop]:before:inset-x-0 data-[drop]:before:h-0.5 data-[drop]:before:rounded-full data-[drop]:before:bg-primary data-[drop]:before:content-['']",
        'data-[drop=before]:before:-top-[6px] data-[drop=after]:before:-bottom-[6px]'
      )}
    >
      <KanbanCardBody card={card} columnId={columnId} />
      <KanbanCardMenu card={card} columnId={columnId} index={index} />
    </div>
  );
}
KanbanCard.displayName = 'KanbanCard';
