import { buttonVariants } from "@djangocfg/ui-core/components";

import { readActions, type ActionsPayload, type ChatMessage } from "../../core";
import { useObjectLink } from "./object-row";

/** The buttons of an answer: one set, the last that a tool sent. */
export function actionsOf(message: ChatMessage): ActionsPayload | null {
  for (let i = message.parts.length - 1; i >= 0; i -= 1) {
    const part = message.parts[i]!;
    const data = part.type === "data" && part.kind === "actions" ? readActions(part.data) : null;
    if (data) return data;
  }
  return null;
}

function Action({ href, label, first }: { href: string; label: string; first: boolean }) {
  const link = useObjectLink(href);
  return link ? (
    <a className={`chat-action ${buttonVariants({ size: "sm", variant: first ? "default" : "outline" })}`} {...link}>
      {label}
    </a>
  ) : null;
}

/** `actions`: up to three buttons that lead to pages, the first one stands out. They wrap in a narrow panel, and a long label wraps inside its button. */
export function ActionsBlock({ data }: { data: ActionsPayload }) {
  return (
    <div className="chat-actions" data-block="actions">
      {data.note ? <p className="chat-actions-note">{data.note}</p> : null}
      <div className="chat-actions-row">
        {data.links.map((link, i) => (
          <Action key={i} href={link.href} label={link.label} first={i === 0} />
        ))}
      </div>
    </div>
  );
}
