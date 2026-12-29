import { useEffect, useRef, useState } from "react";

import { calm, calmStart, NOTHING_SAID, sayAt, type Said, type Shown } from "../../core/run/calm";
import type { RunView } from "../../core/run/view";

/** A server's clock may stand far from this one: a start that cannot be true is not counted from. */
const startOf = (given: number | undefined): number => {
  const now = Date.now();
  return given !== undefined && now - given >= 0 && now - given < 60_000 ? given : now;
};

/** What the live line shows, by the calm rules (`core/run/calm`), on this browser's clock. */
export function useCalmLine(view: RunView, live: boolean, startedAt: number | undefined): { readonly shown: Shown; readonly startedAt: number } {
  const [start] = useState(() => startOf(startedAt));
  const state = useRef(calmStart(start));
  const [shown, setShown] = useState(state.current.shown);

  useEffect(() => {
    if (!live) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = (): void => {
      const now = Date.now();
      const next = calm(state.current, view, now);
      // Told only of a change: a fast stream looks here at every chunk, and an update from an effect each time is a loop to React.
      if (next.state.shown !== state.current.shown) setShown(next.state.shown);
      state.current = next.state;
      if (next.wakeAt !== null) timer = setTimeout(look, Math.max(16, next.wakeAt - now));
    };
    look();
    return () => clearTimeout(timer);
  }, [view, live]);

  return { shown, startedAt: start };
}

/** What a screen reader hears of the line: now and then while it works, and the done line once. */
export function useSpokenLine(text: string, live: boolean, startedAt: number): string {
  const said = useRef<Said>(NOTHING_SAID);
  const [spoken, setSpoken] = useState("");

  useEffect(() => {
    if (!live) return;
    const at = sayAt(said.current, text, startedAt);
    if (at === null) return;
    const timer = setTimeout(() => {
      said.current = { count: said.current.count + 1, at: Date.now(), text };
      setSpoken(text);
    }, Math.max(0, at - Date.now()));
    return () => clearTimeout(timer);
  }, [text, live, startedAt]);

  return live ? spoken : text;
}
