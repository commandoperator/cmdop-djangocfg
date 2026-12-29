'use client';

import { DragDropProvider, type DragEndEvent, type DragMoveEvent, type DragStartEvent } from '@dnd-kit/react';
import { useCallback, useEffect, useRef } from 'react';

import { dragOptions } from '../drag/options';
import { useTreeContext } from './context/TreeContext';
import { resolveDropZone } from './data/dnd';
import type { TreeItemId } from './types';

interface TreeDndProviderProps {
  children: React.ReactNode;
}

const OPTIONS = dragOptions('none');

/**
 * Wrap Tree's body in a `<DragDropProvider>` when DnD is enabled.
 *
 * One central handler finds what is under the pointer and decides the drop
 * zone (`before` / `inside` / `after`) from the row's box. Rows only register
 * `useDraggable`: no listener and no drop target per row, so dragging across
 * 1000 rows stays cheap. (The library looks for a target by the element that
 * moves; here nothing moves, the row stays and a line shows the place.)
 *
 * Mouse, pen and finger (a finger holds first, so a swipe scrolls). From
 * the keyboard a node moves by cut and paste.
 */
export function TreeDndProvider({ children }: TreeDndProviderProps) {
  const ctx = useTreeContext();
  const { dnd } = ctx;
  const surface = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);

  const aim = useCallback(() => {
    const root = surface.current;
    if (!root || !pointer.current) return;
    const { x, y } = pointer.current;
    const current = dnd.dropTarget;
    const hit = root.ownerDocument.elementFromPoint(x, y)?.closest<HTMLElement>('[data-tree-row], [data-tree-empty-area]');
    if (!hit || !root.contains(hit)) {
      if (current !== null) dnd.setDropTarget(null);
      return;
    }
    const id = hit.dataset.id;
    // The empty ground below the rows is the root.
    if (id === undefined) {
      if (current?.id !== null) dnd.setDropTarget({ id: null, position: 'inside' });
      return;
    }
    // `data-folder` on the row tells whether `inside` is allowed.
    const position = resolveDropZone({ pointerY: y, rowRect: hit.getBoundingClientRect(), isFolder: hit.dataset.folder === 'true' });
    if (current?.id !== id || current.position !== position) dnd.setDropTarget({ id, position });
  }, [dnd]);

  const handleDragStart = useCallback(
    ({ operation }: DragStartEvent) => {
      if (operation.source) dnd.beginDrag(operation.source.id as TreeItemId);
    },
    [dnd],
  );

  const handleDragMove = useCallback(
    ({ operation, to, by }: DragMoveEvent) => {
      const { x, y } = operation.position.current;
      pointer.current = to ?? { x: x + (by?.x ?? 0), y: y + (by?.y ?? 0) };
      aim();
    },
    [aim],
  );

  const handleDragEnd = useCallback(
    (e: DragEndEvent) => {
      pointer.current = null;
      if (e.canceled) dnd.cancelDrag();
      else void dnd.commitDrop();
    },
    [dnd],
  );

  // The list scrolls under a pointer that stands still (at its edge, or by the wheel).
  const dragging = dnd.draggingIds.size > 0;
  useEffect(() => {
    const doc = surface.current?.ownerDocument;
    if (!dragging || !doc) return;
    doc.addEventListener('scroll', aim, { capture: true, passive: true });
    return () => doc.removeEventListener('scroll', aim, { capture: true });
  }, [dragging, aim]);

  if (!dnd.active) {
    return <>{children}</>;
  }

  return (
    <DragDropProvider {...OPTIONS} onDragStart={handleDragStart} onDragMove={handleDragMove} onDragEnd={handleDragEnd}>
      <div ref={surface} className="contents" data-tree-dnd-surface="">
        {children}
      </div>
    </DragDropProvider>
  );
}
