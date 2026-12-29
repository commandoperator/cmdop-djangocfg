import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { runToMarkdown, type ExportWords } from "../../core/run/export";
import { PAGE_SIZE, windowSteps } from "../../core/run/paging";
import { phraseText, type StepPhrase } from "../../core/run/phrase";
import type { ResolvedPrivacy } from "../../core/run/privacy";
import { isQuietStep, type RunStep, type RunView } from "../../core/run/view";
import { isRovingKey, nextIndex } from "../../core/screen/roving";
import { fill, useChatCopy } from "../../../i18n";
import type { RunOptions } from "./options";
import { StepRow } from "./step";

/** Copies the trace as Markdown: exactly what the screen shows. Drawn only inside the opened block, at the end of the list. */
function CopyTrace({ markdown }: { markdown: () => string }) {
  const { run } = useChatCopy();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(markdown());
      setCopied(true);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard refused: the button simply does not confirm */
    }
  };
  return (
    <>
      <button type="button" className="chat-run-copy" aria-label={run.copy} title={run.copy} onClick={() => void copy()}>
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      </button>
      <span className="sr-only" role="status">
        {copied ? run.copied : ""}
      </span>
    </>
  );
}

export interface RunListProps {
  readonly id: string;
  readonly view: RunView;
  readonly options: RunOptions;
  readonly privacy: ResolvedPrivacy;
  readonly phrase: (step: RunStep) => StepPhrase;
}

/** The opened block: the steps under a thin rule. In a file of its own, which most readers never load (`block.tsx`). */
export function RunList({ id, view: whole, options, privacy, phrase }: RunListProps) {
  const copy = useChatCopy();
  const [limit, setLimit] = useState(PAGE_SIZE);
  // Bookkeeping (model requests, usage) only where the host asks for it.
  const view = options.usage === true ? whole : { ...whole, steps: whole.steps.filter((step) => !isQuietStep(step)) };
  const title = (step: RunStep): string => phraseText(phrase(step));
  const win = windowSteps(view.steps, limit, title);
  const exportWords: ExportWords = { title, status: (s) => copy.run.status[s as keyof typeof copy.run.status] ?? s, arguments: copy.run.arguments, result: copy.run.result };

  const onKeyDown = (event: KeyboardEvent<HTMLOListElement>): void => {
    if (!isRovingKey(event.key)) return;
    const toggles = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-run-toggle]")];
    const next = nextIndex(event.key, toggles.indexOf(document.activeElement as HTMLElement), toggles.length);
    if (next === null || toggles.indexOf(document.activeElement as HTMLElement) < 0) return;
    event.preventDefault();
    toggles[next]?.focus();
  };

  return (
    <div id={id} className="chat-run-body">
      <ol className="chat-run-steps" aria-label={copy.run.label} onKeyDown={onKeyDown}>
        {win.earlier === null ? null : (
          <li className="chat-run-earlier">
            {fill(copy.run.earlier, { count: win.earlier.count })}: {win.earlier.top.map((t) => `${t.name} ×${t.count}`).join(", ")}
          </li>
        )}
        {win.shown.map((step) => (
          <StepRow key={step.id} step={step} phrase={phrase(step)} privacy={privacy} />
        ))}
      </ol>
      {win.hidden > 0 ? (
        <button type="button" className="chat-run-more" onClick={() => setLimit(limit + PAGE_SIZE)}>
          {fill(copy.run.more, { count: Math.min(PAGE_SIZE, win.hidden) })}
        </button>
      ) : null}
      {view.omitted === undefined ? null : <p className="chat-run-note">{fill(copy.run.omitted, { count: view.omitted })}</p>}
      {options.allowCopy === false ? null : <CopyTrace markdown={() => runToMarkdown(view, privacy, exportWords)} />}
    </div>
  );
}
