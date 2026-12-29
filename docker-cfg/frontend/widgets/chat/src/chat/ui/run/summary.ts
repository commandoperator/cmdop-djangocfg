import type { Locale } from "@djangocfg/i18n/copy";
import { formatDurationMs } from "@djangocfg/widget-kit";

import { fill, plural, type ChatCopy } from "../../../i18n";
import { foldedLine, type LineTone, type LineWords, type RunLine } from "../../core/run/line";
import { phraseText, type StepPhrase } from "../../core/run/phrase";
import type { RunStep, RunView } from "../../core/run/view";

/** The dictionary as the headless line reads it. */
export function lineWords(copy: ChatCopy): LineWords {
  const { run, tool, transcript } = copy;
  return {
    verb: run.verb,
    bare: run.bare,
    readPart: run.readPart,
    notRead: run.notRead,
    notDone: run.notDone,
    working: run.working,
    done: run.done,
    kind: (kind) => (Object.hasOwn(run.kind, kind) ? run.kind[kind as keyof typeof run.kind] : run.kind.note),
    thinking: transcript.thinking,
    stopped: tool.cancelled,
    worked: (ms) => fill(run.worked, { time: spokenTime(ms, copy) }),
  };
}

/** "8s": whole seconds (at least 1), never a decimal, in the language's own unit; a minute or more reads as the kit's "1m 5s". */
export const spokenTime = (ms: number, copy: ChatCopy): string =>
  ms < 60_000 ? fill(copy.transcript.thinkingElapsed, { seconds: Math.max(1, Math.round(ms / 1000)) }) : formatDurationMs(ms);

/** What stands after the phrase and "+2" of a done run: the time and what went wrong. */
export function lineTail(line: RunLine, copy: ChatCopy, language: Locale): string[] {
  return [
    ...(line.totalMs === undefined ? [] : [spokenTime(line.totalMs, copy)]),
    ...(line.failed > 0 ? [fill(copy.run.failed, { count: line.failed })] : []),
    ...(line.tools > 0 ? [plural(copy.run.tools, line.tools, language)] : []),
  ];
}

/** "not read: ", inside a line: the dictionary's phrase starts a sentence. */
export function notReadInside(copy: ChatCopy, language: Locale): string {
  const [first = "", ...rest] = copy.run.notRead;
  return first.toLocaleLowerCase(language) + rest.join("");
}

/** The whole line as one sentence, for a screen reader: "+2" is said in words. No running seconds: they would be read at every tick. */
export function lineText(line: RunLine, copy: ChatCopy, language: Locale): string {
  const more = (count: number): string => (count > 0 ? ` ${fill(copy.run.andMore, { count })}` : "");
  const { notRead } = line;
  const refused = notRead === undefined ? [] : [fill(notReadInside(copy, language), { object: `${notRead.names.join(", ")}${more(notRead.more)}`.trim() })];
  return [`${phraseText(line.phrase)}${more(line.more)}`, ...lineTail(line, copy, language), ...refused].join(" · ");
}

export type SummaryTone = LineTone;

/**
 * The line a run reads as, in words, for a host that draws its own: "Reading example.com…"
 * while it works, then "Read example.com and 2 more · 8s", "Worked for 10s · 1 failed" or
 * "Stopped · 3 tools". `title` is a step's phrase.
 */
export function runSummary(view: RunView, copy: ChatCopy, language: Locale, title: (step: RunStep) => string): { text: string; tone: SummaryTone } {
  if (view.status === "running") {
    const { current } = view;
    return { text: current === undefined ? copy.run.working : `${title(current).replace(/[.…]+$/, "")}…`, tone: "live" };
  }
  const phraseOf = (step: RunStep): StepPhrase => ({ before: title(step), after: "", named: false });
  const line = foldedLine(view, lineWords(copy), phraseOf);
  return { text: lineText(line, copy, language), tone: line.tone };
}
