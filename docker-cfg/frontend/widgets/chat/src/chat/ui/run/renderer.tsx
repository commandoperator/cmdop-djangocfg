import type { ChatMessage, RunPart } from "../../core/conversation/parts";
import { resolvePrivacy } from "../../core/run/privacy";
import { isVisiblePart } from "../../core/run/view";
import type { PartRenderer } from "../../primitives";
import { RunBlock } from "./block";
import type { RunOptions } from "./options";
import { findLast } from "../../utils/find-last";

/**
 * The renderer a host registers under `run`: `renderers={{ run: createRunRenderer(options) }}`.
 *
 * `AssistantChat` registers it by itself; a `<Chat>` opts in. With it, adjacent thoughts, tool calls and trace steps of a turn are one
 * block (`planRuns`); without it the chat draws them one by one (the fold of settled
 * calls) as before. The privacy is resolved once here, so every block of the chat
 * shows the same, and a pattern that does not compile closes the detail rather than
 * opening it.
 */
export function createRunRenderer(options: RunOptions = {}): PartRenderer {
  const privacy = resolvePrivacy(options);
  return function RunRenderer({ part, message }) {
    if (part.type !== "run") return null;
    return <RunBlock run={part} options={options} privacy={privacy} live={isLive(part, message)} complete={message.status.state === "complete"} {...(message.parts[0] === part.parts[0] ? { startedAt: message.createdAt } : {})} />;
  };
}

/** The turn is on and nothing the reader can see follows the run: it folds when the words begin, not when a step ends. */
function isLive(run: RunPart, message: ChatMessage): boolean {
  const last = findLast(message.parts, isVisiblePart);
  return message.status.state === "streaming" && last !== undefined && run.parts.includes(last);
}
