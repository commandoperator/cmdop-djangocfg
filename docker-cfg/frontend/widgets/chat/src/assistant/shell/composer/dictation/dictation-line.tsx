'use client';

import { X } from 'lucide-react';

import { Button } from '@djangocfg/ui-core/components';

import { useAssistantCopy, type AssistantCopy } from '../../../../i18n/assistant';
import type { Dictation, DictationView } from './dictation';
import { useDictationView } from './use-dictation';

function reasonOf(why: Extract<DictationView, { kind: 'failed' }>['why'], copy: AssistantCopy): string {
  if (why === 'microphone') return copy.errMicrophone;
  if (why === 'no_speech') return copy.errNothingHeard;
  if (why === 'rate_limited') return copy.errDictationRate;
  if (why === 'network' || why === 'failed' || why === 'unavailable') return copy.errDictation;
  // `say_again` too: the browser listens next, so this is a request and not a fault.
  return copy.errDictationAgain;
}

/** The line above the field, for a dictation that failed and for nothing else: everything in the normal course is in the composer's own row (`DictationRow`). */
export function DictationLine({ dictation }: { dictation: Dictation }) {
  const copy = useAssistantCopy();
  const view = useDictationView(dictation);
  if (view.kind !== 'failed') return null;
  return (
    <div data-dictation="failed" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-1 pb-2 text-xs text-muted-foreground">
      <span role="status" className="min-w-0">{reasonOf(view.why, copy)}</span>
      <span className="ms-auto flex shrink-0 items-center gap-1">
        {view.retry ? <Button type="button" size="sm" variant="outline" onClick={() => dictation.retry()}>{copy.retry}</Button> : null}
        <Button type="button" size="sm" variant="ghost" aria-label={copy.close} onClick={() => dictation.dismiss()}><X aria-hidden className="size-4" /></Button>
      </span>
    </div>
  );
}
