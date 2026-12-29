'use client';

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Check, LoaderCircle, Paperclip, X } from 'lucide-react';

import { useIsTouch } from '@djangocfg/ui-core/hooks';

import { ComposerAttach, ComposerButton } from '../../../../chat/composer';
import { useAssistantCopy } from '../../../../i18n/assistant';
import type { Dictation } from './dictation';
import { useDictationView } from './use-dictation';

const TICK_MS = 100;

const clock = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

/** Time, and loudness where there is a sound to measure. Drawn ten times a second, so it is a component of its own. */
function Meter({ since, level }: { since: number; level?: () => number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <>
      {level ? (
        <span aria-hidden className="h-1.5 w-12 min-w-6 shrink overflow-hidden rounded-full bg-muted">
          <span className="block h-full origin-left rounded-full bg-destructive rtl:origin-right" style={{ transform: `scaleX(${Math.max(0.04, level()).toFixed(2)})` }} />
        </span>
      ) : null}
      <span role="timer" className="shrink-0 tabular-nums" dir="ltr">{level ? `${clock(Date.now() - since)} / 1:00` : clock(Date.now() - since)}</span>
    </>
  );
}

/**
 * The composer's bottom row while somebody dictates: Cancel at the start, what happens in the middle, and one main button where Send stands. It is Done, and the
 * same button waits while the server writes: it never leaves its place, so a finger or the focus on it does not land on something else.
 */
export function DictationRow({ dictation }: { dictation: Dictation }) {
  const copy = useAssistantCopy();
  const view = useDictationView(dictation);
  const main = useRef<HTMLButtonElement>(null);
  const touch = useIsTouch();
  const onTouch = useRef(touch);
  onTouch.current = touch;

  // The microphone that was pressed is hidden now, and this row goes in its turn: the focus is handed on both times. A caret in the field stays there.
  useLayoutEffect(() => {
    const button = main.current;
    const box = button?.closest('.composer-box');
    const row = button?.closest('.composer-controls');
    const active = document.activeElement;
    const lost = active === null || active === document.body || (active.closest('.chat-column')?.contains(button ?? null) && !(active instanceof HTMLTextAreaElement));
    if (lost) button?.focus({ preventScroll: true });
    return () => {
      if (!box || !row?.contains(document.activeElement)) return;
      window.setTimeout(() => {
        const send = box.querySelector<HTMLButtonElement>('.composer-main');
        // Send is off over an empty draft. On a phone the field would raise the keyboard, so there it is the microphone.
        const next = send && !send.disabled ? send : box.querySelector<HTMLElement>(onTouch.current ? '.composer-mic' : 'textarea');
        next?.focus({ preventScroll: true });
      }, 0);
    };
  }, []);

  if (view.kind !== 'listening' && view.kind !== 'writing') return null;
  const writing = view.kind === 'writing';
  const since = view.kind === 'listening' ? view.since : null;
  const live = view.kind === 'listening' && view.live;
  const waits = since === null;
  // Enter anywhere else is Done; on a button of this row it is that button's.
  const ownEnter = (event: KeyboardEvent) => { if (event.key === 'Enter') event.stopPropagation(); };
  const said = writing ? copy.dictationWriting : waits ? copy.dictationAllow : copy.dictationListening;
  return (
    <div data-dictation={view.kind} onKeyDown={ownEnter} className="flex min-w-0 flex-1 items-center gap-1">
      <ComposerButton aria-label={copy.dictationCancel} tooltip={copy.dictationCancel} onClick={() => dictation.cancel()}>
        <X aria-hidden />
      </ComposerButton>
      <div className="flex min-w-0 flex-1 items-center justify-center gap-2 text-xs leading-4 text-muted-foreground">
        {/* Announced once a state; beside a level it is only heard, for the level shows it. Two lines are no higher than the buttons. */}
        <span role="status" className={waits || live ? 'line-clamp-2 min-w-0 text-center' : 'sr-only'}>{said}</span>
        {since === null ? null : <Meter since={since} {...(live ? {} : { level: dictation.level })} />}
      </div>
      <span className="hidden @sm:inline-flex">
        <ComposerAttach disabled><Paperclip className="size-4" aria-hidden /></ComposerAttach>
      </span>
      {/* `aria-disabled` and not `disabled`: a disabled button drops the focus. */}
      <ComposerButton
        ref={main}
        tone="primary"
        className="composer-main aria-disabled:opacity-60"
        aria-label={writing ? copy.dictationWriting : copy.dictationDone}
        aria-disabled={waits || undefined}
        aria-busy={writing || undefined}
        onClick={() => { if (!waits) dictation.finish(); }}
      >
        {writing ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden /> : <Check aria-hidden />}
      </ComposerButton>
    </div>
  );
}
