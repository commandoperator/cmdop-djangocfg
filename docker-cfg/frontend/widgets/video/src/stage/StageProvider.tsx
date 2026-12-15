'use client';

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import { LAYER } from './layers';
import { createStage, pickCenter, type Entry, type Stage, type StageMessage } from './stage';

const StageContext = createContext<Stage | null>(null);
const NONE: readonly Entry[] = [];

/** The stage of this player, or null outside one (a story, a bare view): every hook below then does nothing. */
export const useStage = (): Stage | null => useContext(StageContext);

/** Makes a stage for everything below unless one is already above (the host's, which then also hears the player's own lines). */
export function StageScope({ children }: { children: ReactNode }) {
  const parent = useContext(StageContext);
  const [own] = useState<Stage | null>(() => (parent ? null : createStage()));
  const stage = parent ?? own;
  return <StageContext.Provider value={stage}>{children}</StageContext.Provider>;
}

/**
 * Says `msg` in the middle of the picture while it is non-null, takes it back when it turns null or the component goes. Handlers are read
 * through a ref, so a new closure each render does not re-register the message; what makes it a different message is its text, tone, ring,
 * ttl and button label.
 */
export function useStageMessage(msg: StageMessage | null): void {
  const stage = useStage();
  const latest = useRef(msg);
  latest.current = msg;
  const id = msg?.id;
  const key = msg ? [msg.tone, msg.text, msg.spinner ? 1 : 0, msg.progress ?? '', msg.ttlMs ?? '', msg.action?.label ?? '', msg.onClose ? 1 : 0, msg.closeLabel ?? ''].join('|') : '';
  useEffect(() => {
    const m = latest.current;
    if (!stage || !m) return;
    const { action, onClose } = m;
    stage.put({
      ...m,
      ...(action ? { action: { label: action.label, onClick: () => latest.current?.action?.onClick() } } : {}),
      ...(onClose ? { onClose: () => latest.current?.onClose?.() } : {}),
    });
  }, [stage, key]);
  useEffect(() => {
    if (!stage || !id) return;
    return () => stage.remove(id);
  }, [stage, id]);
}

function useEntries(stage: Stage | null): readonly Entry[] {
  return useSyncExternalStore(
    (l) => (stage ? stage.subscribe(l) : () => {}),
    () => (stage ? stage.get() : NONE),
    () => NONE,
  );
}

/** True while the centre shows a waiting message (a spinner or a ring): the skin's own buffering spinner steps aside, one indicator at a time. */
export function useStageBusy(): boolean {
  const stage = useStage();
  const now = pickCenter(useEntries(stage));
  return !!now && (now.spinner === true || now.progress !== undefined);
}

/** True while the centre says anything at all: a resting surface (the pause mark) steps aside so two things never share the middle. */
export function useStageSpeaking(): boolean {
  const stage = useStage();
  return !!pickCenter(useEntries(stage));
}

function Ring({ progress }: { progress?: number | undefined }) {
  const R = 9;
  const C = 2 * Math.PI * R;
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={`size-8 ${progress === undefined ? 'motion-safe:animate-spin' : 'motion-safe:animate-spin [animation-duration:1.6s]'}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <circle cx="12" cy="12" r={R} opacity="0.25" />
      {progress === undefined ? (
        <path d="M21 12a9 9 0 0 0-9-9" />
      ) : (
        <circle cx="12" cy="12" r={R} strokeDasharray={`${progress * C} ${C}`} transform="rotate(-90 12 12)" className="transition-[stroke-dasharray] duration-700 ease-out motion-reduce:transition-none" />
      )}
    </svg>
  );
}

/**
 * THE one centred slot over the picture: the winning message of the stage, as [ring] [short line] [pill] [x]. A waiting or failing message dims the
 * picture a touch so the line reads on a poster; a notice does not (the film goes on under it). Only the buttons take the pointer. Rendered once inside the
 * skin (so it is there in fullscreen); `fallback` is the provider's own copy for an engine with no skin, drawn only while no skin layer exists.
 */
export function StageCenter({ fallback = false, lower = false }: { fallback?: boolean; /** Something else owns the middle (the site's mark on a placeholder): the line sits in the lower third instead. */ lower?: boolean }) {
  const stage = useStage();
  const entries = useEntries(stage);
  const layers = useSyncExternalStore(
    (l) => (stage ? stage.subscribe(l) : () => {}),
    () => (stage ? stage.layers() : 0),
    () => 0,
  );
  useEffect(() => (stage && !fallback ? stage.attach() : undefined), [stage, fallback]);
  const now = pickCenter(entries);
  if (!now || (fallback && layers > 0)) return null;
  const dim = now.tone !== 'notice';
  return (
    <div role="status" aria-live="polite" data-stage-center={now.id} className={`pointer-events-none absolute inset-0 ${LAYER.stage} grid px-6 ${lower ? 'content-end justify-items-center pb-[12%]' : 'place-items-center'} ${dim ? 'bg-black/30' : ''}`}>
      <div className="flex max-w-[min(26rem,100%)] flex-col items-center gap-3 text-center text-white">
        {now.spinner || now.progress !== undefined ? <Ring progress={now.progress} /> : null}
        <div className={`${now.action || now.onClose ? 'pointer-events-auto' : ''} inline-flex max-w-full items-center gap-2 rounded-full bg-black/55 py-1.5 ps-4 pe-2 backdrop-blur-sm`}>
          <span className="line-clamp-2 text-base font-medium leading-snug drop-shadow">{now.text}</span>
          {now.action ? (
            <button type="button" onClick={now.action.onClick} className="shrink-0 cursor-pointer rounded-full bg-white/90 px-4 py-1.5 text-sm font-medium text-black hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
              {now.action.label}
            </button>
          ) : null}
          {now.onClose ? (
            <button type="button" onClick={now.onClose} aria-label={now.closeLabel ?? ''} className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
              <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
