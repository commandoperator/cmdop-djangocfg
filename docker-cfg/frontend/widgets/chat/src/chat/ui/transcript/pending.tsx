import { memo } from "react";

import { TurnMark } from "./turn-mark";
import { ELAPSED_AFTER_MS, useElapsedSeconds } from "./use-elapsed";

export interface PendingIndicatorProps {
  /**
   * What the wait is for — "Thinking…", say. Optional: the dots alone already
   * say "something is happening", and a label is the host's copy.
   */
  readonly label?: string;
  readonly className?: string;
  /**
   * Rendered beside the label once the wait passes `elapsedAfterMs`, given the
   * whole seconds waited.
   *
   * Absent ⇒ no counter, which is the right default: a number invites watching
   * it. It earns its place only in the long tail, where an agent thinking for
   * forty seconds is otherwise indistinguishable from a hung one.
   */
  readonly elapsed?: (seconds: number) => string;
  /** How long to stay quiet before the counter appears. */
  readonly elapsedAfterMs?: number;
}

/**
 * The "your turn was sent, nothing has come back yet" row.
 *
 * Carries `TurnMark` in its waiting state — the same shape that leads the reply
 * once text starts and rests under it when the turn ends. Three bouncing dots
 * lived here before, and their fault was being a dead end: they said "busy",
 * then vanished, so the end of an answer was marked by nothing at all.
 *
 * `aria-live="off"` on the row: the transcript already announces turn start and
 * end through one polite region, and a second live region here would make every
 * reply be announced twice.
 */
function PendingIndicatorRaw({
  label,
  className,
  elapsed,
  elapsedAfterMs = ELAPSED_AFTER_MS,
}: PendingIndicatorProps) {
  const seconds = useElapsedSeconds(elapsed !== undefined, elapsedAfterMs);

  return (
    <div className={className} aria-live="off">
      <span className="chat-line-icon">
        <TurnMark state="waiting" />
      </span>
      {label === undefined ? null : <span>{label}</span>}
      {seconds === null || elapsed === undefined ? null : (
        <span className="tabular-nums">{elapsed(seconds)}</span>
      )}
    </div>
  );
}

export const PendingIndicator = memo(PendingIndicatorRaw);
