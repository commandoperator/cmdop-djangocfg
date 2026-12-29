'use client';

import { MoreHorizontal } from 'lucide-react';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@djangocfg/ui-core/components';

import type { KanbanCard, KanbanColumnId } from '../types';
import { useKanbanContext } from '../context/KanbanContext';

/** The same moves without a pointer. The button shows on hover and focus, and always where nothing hovers. */
export function KanbanCardMenu({ card, columnId, index }: { card: KanbanCard; columnId: KanbanColumnId; index: number }) {
  const { columns, labels, accepts, placeCard } = useKanbanContext();
  const last = (columns.find((column) => column.id === columnId)?.cards.length ?? 0) - 1;
  const targets = columns.filter((column) => column.id !== columnId && accepts(card.id, column.id));
  if (last < 1 && targets.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={labels.move}
          className="absolute right-1 top-1 size-6 bg-background opacity-0 focus-visible:opacity-100 group-hover/card:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <MoreHorizontal aria-hidden className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {index > 0 ? <DropdownMenuItem onSelect={() => placeCard(card.id, columnId, index - 1)}>{labels.up}</DropdownMenuItem> : null}
        {index < last ? <DropdownMenuItem onSelect={() => placeCard(card.id, columnId, index + 1)}>{labels.down}</DropdownMenuItem> : null}
        {last > 0 && targets.length > 0 ? <DropdownMenuSeparator /> : null}
        {targets.length > 0 ? <DropdownMenuLabel>{labels.moveTo}</DropdownMenuLabel> : null}
        {targets.map((column) => (
          <DropdownMenuItem key={column.id} onSelect={() => placeCard(card.id, column.id, column.cards.length)}>
            {column.title}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
