import { ChevronDown } from "lucide-react";
import { Fragment, useMemo } from "react";

import { fill, useChatCopy, useChatLanguage } from "../../../i18n";
import type { ChatMessage } from "../../core/conversation/parts";
import type { RunLine } from "../../core/run/line";
import { unopenedOf } from "../../core/run/place";
import { TurnMark } from "../transcript/turn-mark";
import { ELAPSED_AFTER_MS, useElapsedSeconds } from "../transcript/use-elapsed";
import { NotReadIcon, StepIcon } from "./glyphs";
import { Host, Phrase } from "./phrase";
import { lineTail, notReadInside } from "./summary";

/** "+2" to the eye, "and 2 more" to the ear. */
function More({ count }: { count: number }) {
  const { run } = useChatCopy();
  if (count === 0) return null;
  return (
    <>
      <span className="chat-run-aside" aria-hidden>
        <bdi dir="ltr">+{count}</bdi>
      </span>
      <span className="sr-only"> {fill(run.andMore, { count })}</span>
    </>
  );
}

const trimmed = (text: string): string => text.replace(/[.…]+$/, "");

/** The seconds of the wait on screen, by this clock, from the fifth on. */
function Seconds({ since }: { since: number }) {
  const { transcript } = useChatCopy();
  const seconds = useElapsedSeconds(true, ELAPSED_AFTER_MS, since);
  return seconds === null ? null : <span className="chat-run-aside" aria-hidden>{fill(transcript.thinkingElapsed, { seconds })}</span>;
}

/**
 * The line's inside, live or done. Only the phrase gives way when the room is short;
 * "+2", the time and the chevron never do, and what was not read takes a second row. Over the
 * open list it is left out: the list names it.
 */
export function LineView({ line, since, toggles, open }: { line: RunLine; since?: number; toggles: boolean; open: boolean }) {
  const copy = useChatCopy();
  const language = useChatLanguage();
  const { phrase, step } = line;
  const notRead = open ? undefined : line.notRead;
  const thinking = step === undefined && line.tone === "live";
  // The verb may end the sentence; the dots follow whatever does.
  const dots = line.going === true && !thinking;
  const spoken = dots ? { ...phrase, before: phrase.object === undefined ? trimmed(phrase.before) : phrase.before, after: trimmed(phrase.after) } : phrase;
  const [notReadBefore = "", notReadAfter = ""] = notReadInside(copy, language).split("{{object}}");
  const tail = lineTail(line, copy, language);
  const failures = fill(copy.run.failed, { count: line.failed });
  return (
    <>
      {thinking ? (
        <span className="chat-line-icon">
          <TurnMark state="waiting" />
        </span>
      ) : step === undefined ? null : (
        <span className="chat-line-icon" data-tone={line.tone}>
          <StepIcon step={step} />
        </span>
      )}
      <span className="chat-run-line" data-tone={line.tone} data-thinking={thinking || undefined}>
        <span className="chat-run-say">
          <Phrase phrase={spoken} />
          <More count={line.more} />
          {dots ? <span className="chat-run-dots">…</span> : null}
          {since === undefined || line.going !== true ? null : <Seconds key={since} since={since} />}
          {tail.length === 0 ? null : (
            <span className="chat-run-aside">
              ·{" "}
              <bdi>
                {tail.map((words, index) => (
                  <Fragment key={words}>
                    {index === 0 ? "" : " · "}
                    <span className={words === failures ? "chat-run-failures" : undefined}>{words}</span>
                  </Fragment>
                ))}
              </bdi>
            </span>
          )}
        </span>
        {notRead === undefined ? null : (
          <span className="chat-run-refused">
            <NotReadIcon />
            <span className="sr-only">. </span>
            <span className="chat-run-phrase" dir="auto">
              <span>{notReadBefore}</span>
              {notRead.names.map((name, index) => (
                <span key={name} className="chat-run-phrase">
                  {index === 0 ? null : <span>, </span>}
                  <Host name={name} />
                </span>
              ))}
              <span>{notReadAfter}</span>
            </span>
            <More count={notRead.more} />
          </span>
        )}
      </span>
      {toggles ? <ChevronDown className="chat-run-chevron" aria-hidden /> : null}
    </>
  );
}

/** Under an answer for which no page opened: "This answer was written without opening shop.example." Nothing otherwise. */
export function UnopenedNote({ message }: { message: ChatMessage }) {
  const { run } = useChatCopy();
  const names = useMemo(() => unopenedOf(message), [message]);
  if (names.length === 0) return null;
  const [before = "", after = ""] = run.unopened.split("{{object}}");
  return (
    <p role="note" dir="auto" className="chat-run-unopened">
      {before}
      {names.map((name, index) => (
        <Fragment key={name}>
          {index === 0 ? "" : ", "}
          <bdi dir="ltr">{name}</bdi>
        </Fragment>
      ))}
      {after}
    </p>
  );
}
