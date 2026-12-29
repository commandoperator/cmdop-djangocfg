import { memo, useCallback, useEffect, useId, useMemo, useState } from "react";

import type { RunPart } from "../../core/conversation/parts";
import { foldedLine, liveLine } from "../../core/run/line";
import { stepPhrase, type StepPhrase } from "../../core/run/phrase";
import { resolvePrivacy, sourceTitle, type ResolvedPrivacy } from "../../core/run/privacy";
import { selectRun, type RunStep } from "../../core/run/view";
import { useChatCopy, useChatLanguage } from "../../../i18n";
import { LineView } from "./line";
import type { RunOptions } from "./options";
import { useCalmLine, useSpokenLine } from "./use-calm-line";
import { lineText, lineWords } from "./summary";

export interface RunBlockProps {
  readonly run: RunPart;
  readonly options?: RunOptions;
  /** Resolved once by the renderer factory; resolved here when a host mounts the block itself. */
  readonly privacy?: ResolvedPrivacy;
  /** The agent is at work and no words follow yet. Absent: while a step is open. */
  readonly live?: boolean;
  /** The turn came to its end: a step without one of its own was not stopped. */
  readonly complete?: boolean;
  /** When the wait began (a `Date.now()`), for the seconds beside "Thinking". Absent: when the block came. */
  readonly startedAt?: number;
}

const NO_OPTIONS: RunOptions = {};

type List = typeof import("./list").RunList;
let loaded: List | null = null;

/** The opened list, with its details and the copy, loads when a reader reaches for it, or a failed step opens it. */
export const loadRunList = async (): Promise<List> => (loaded ??= (await import("./list")).RunList);

const preload = (): void => void loadRunList().catch(() => undefined);

/** The list once it is wanted, and a way to ask again: it may not have loaded (offline, a page older than the last release). */
function useRunList(wanted: boolean): readonly [List | null, () => void] {
  const [list, setList] = useState<List | null>(() => loaded);
  const ask = useCallback(() => void loadRunList().then((found) => setList(() => found), () => undefined), []);
  useEffect(() => {
    if (wanted) ask();
  }, [wanted, ask]);
  return [list, ask];
}

/**
 * What the agent does, as one quiet line in the place of "Thinking" ("Reading example.com…"),
 * which folds into what it did ("Read example.com +2 · 8s") and opens into a flat list.
 *
 * Collapsed while it works and once it settled (the answer is what the reader came for); it
 * opens itself when a step failed, not when a page did not open: the line names that. The
 * reader's own click wins over both. Everything shown comes from `selectRun`, the headless
 * view of the parts, and from the privacy in force.
 */
export const RunBlock = memo(function RunBlock({ run: part, options = NO_OPTIONS, privacy: given, live: working, complete = false, startedAt }: RunBlockProps) {
  const copy = useChatCopy();
  const language = useChatLanguage();
  const id = useId();
  const privacy = useMemo(() => given ?? resolvePrivacy(options), [given, options]);
  const view = useMemo(() => selectRun(part.parts, complete), [part.parts, complete]);
  const [override, setOverride] = useState<boolean | null>(options.defaultOpen ?? null);
  const live = working ?? view.status === "running";
  const calm = useCalmLine(view, live, startedAt);

  const words = lineWords(copy);
  /** A source's title is an object only where the privacy lets sources out at all. */
  const phrase = (step: RunStep, isPart?: boolean): StepPhrase => stepPhrase(step, words, options.labels, sourceTitle(step, privacy), isPart);
  const line = live ? liveLine(view, calm.shown, words, phrase) : foldedLine(view, words, phrase);
  const text = lineText(line, copy, language);
  const spoken = useSpokenLine(text, live, calm.startedAt);
  const wanted = override ?? view.counts.failed > 0;
  const [List, ask] = useRunList(wanted && view.steps.length > 0);
  // Open once the list is there: until then, and if it cannot load, the line goes on saying everything.
  const open = wanted && List !== null;

  if (view.steps.length === 0) return null;
  const press = (): void => {
    setOverride(!open);
    if (!open) ask();
  };
  // Before the first step has lasted there is nothing to open, and the row is "Thinking" as it was.
  const toggles = open || !live || line.step !== undefined;

  const inside = <LineView line={line} open={open} toggles={toggles} {...(live ? { since: calm.shown.since } : {})} />;
  return (
    <section className="chat-run" data-status={view.status} data-live={live || undefined}>
      {/* `off`: the words of the line change while it works, and the region below says the few that are worth saying. */}
      <div aria-live="off">
        {toggles ? (
          <button type="button" className="chat-line chat-run-toggle" aria-expanded={open} aria-controls={open ? id : undefined} onPointerEnter={preload} onFocus={preload} onClick={press}>
            {inside}
            {/* The name is the line it shows, with what a press does behind it. */}
            <span className="sr-only">. {open ? copy.run.hide : copy.run.show}</span>
          </button>
        ) : (
          <div className="chat-line">{inside}</div>
        )}
      </div>
      <span className="sr-only" role="status">
        {spoken}
      </span>
      {open ? <List id={id} view={view} options={options} privacy={privacy} phrase={phrase} /> : null}
    </section>
  );
});
