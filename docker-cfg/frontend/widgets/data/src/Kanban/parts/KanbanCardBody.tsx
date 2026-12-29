'use client';

import type { KanbanCard, KanbanColumnId } from '../types';
import { useKanbanContext } from '../context/KanbanContext';

export function KanbanCardBody({ card, columnId }: { card: KanbanCard; columnId: KanbanColumnId }) {
  const { renderCard } = useKanbanContext();
  if (renderCard) return <>{renderCard(card, columnId)}</>;
  return (
    <>
      <h4 className="text-sm font-medium text-foreground">{card.title}</h4>
      {card.description && <p className="mt-1 text-xs text-muted-foreground">{card.description}</p>}
    </>
  );
}
