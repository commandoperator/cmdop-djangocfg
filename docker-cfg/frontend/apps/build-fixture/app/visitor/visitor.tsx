'use client';

import { lazy, Suspense, useState } from 'react';

import { AssistantFab, AssistantFrame } from '@djangocfg/widget-chat/assistant';
import { MarkdownMessage } from '@djangocfg/widget-code/markdown-message';

// As widget-chat/README.md tells a site to do it: the conversation loads at the first opening.
const Conversation = lazy(() => import('./conversation'));

export function Visitor() {
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState(420);
  return (
    <main>
      <MarkdownMessage content={'**A flat** with a view.\n\n- two rooms\n- see [the plan](https://example.com/plan)'} />
      <AssistantFab onClick={() => setOpen(true)} />
      {open && (
        <AssistantFrame
          docked width={width} minWidth={320} maxWidth={720} defaultWidth={420} onWidthChange={setWidth}
          onClose={() => setOpen(false)} labels={{ title: 'Assistant' }}
        >
          <Suspense fallback={null}><Conversation /></Suspense>
        </AssistantFrame>
      )}
    </main>
  );
}
