import React from 'react';

import { CodeBlock, CodeBlockFallback } from './CodeBlock';

/* Mermaid is loaded only when a ```mermaid fence is actually rendered.
 *
 * It was a static import, so the diagram engine entered the bundle of every
 * consumer of this renderer. Measured on the MLS Caribbean property pages
 * 2026-10-17: mermaid and the editor chips accounted for roughly 1.1 MB on a
 * page whose markdown is prose — six sampled listings contained no code fence,
 * no table and no diagram at all.
 *
 * `React.lazy` keeps the call site unchanged; the Suspense fallback is the
 * code block the fence would otherwise have shown, so a diagram that is still
 * loading reads as its own source rather than as empty space.
 */
const Mermaid = React.lazy(() => import('@djangocfg/widget-diagram'));

export interface FenceProps {
  code: string;
  language: string;
  isUser: boolean;
  isCompact: boolean;
  codeTheme: 'dark' | 'light' | 'auto';
}

/** A code fence: the code with its toolbar, or the diagram that it describes. */
export function Fence({ code, language, isUser, isCompact, codeTheme }: FenceProps) {
  if (language === 'mermaid') {
    // Inline render fits the bubble width; the Mermaid component
    // owns its own click-to-fullscreen modal which sizes against
    // the viewport, so we don't cap it here. A previous version
    // hardcoded `max-w-[600px]` and that constraint leaked into
    // the fullscreen modal too — diagram rendered at 600px in the
    // middle of an empty viewport.
    return (
      <div className="my-3 w-full">
        <React.Suspense
          fallback={
            <CodeBlockFallback
              code={code}
              language="mermaid"
              isUser={isUser}
              isCompact={isCompact}
              codeTheme={codeTheme}
            />
          }
        >
          <Mermaid chart={code} isCompact={isCompact} />
        </React.Suspense>
      </div>
    );
  }

  return <CodeBlock code={code} language={language} isUser={isUser} isCompact={isCompact} codeTheme={codeTheme} />;
}
