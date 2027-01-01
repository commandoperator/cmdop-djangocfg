import { Check, X } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button, Input } from "@djangocfg/ui-core/components";

import { useChatCopy } from "../../i18n";
import { usePageLanguage } from "./page-language";
import type { PartRenderProps } from "../primitives";
import { pickConsent, readRequestConfirm, type RequestConfirmPayload, type RequestSend } from "./payload";
import { BLOCK_CARD } from "./style";

export interface RequestResult {
  /** `later`: not now, with a reason; the card stays open. Never stored. */
  readonly state: "sent" | "refused" | "later";
  readonly reference?: string;
  readonly reason?: string;
}

export interface RequestConfirmBlockProps {
  readonly data: RequestConfirmPayload;
  /** The press. Resolves what became of it; rejects with an error carrying `code` and `status` when nothing was sent. */
  readonly onSend: (body: RequestSend) => Promise<RequestResult>;
  /** The answer that carries the card is still streaming: Send waits for it to end. */
  readonly pending?: boolean;
}

type Trouble = "failed" | "limited" | "invalid" | "outdated";

const troubleOf = (error: unknown): Trouble => {
  const { code, status } = (error ?? {}) as { code?: string; status?: number };
  if (code === "superseded") return "outdated";
  if (code === "rate_limited") return "limited";
  return status === 400 ? "invalid" : "failed";
};

/**
 * A request the assistant wrote (django-cfg `offer_request`): the exact text, who gets it, the contact that goes along, and Send. The server sends the
 * text it stored, so nothing here edits it. Until the press nothing is sent, and the card says so by still having its button.
 */
export function RequestConfirmBlock({ data, onSend, pending = false }: RequestConfirmBlockProps) {
  const { human, request: copy } = useChatCopy().blocks;
  const language = usePageLanguage();
  const [result, setResult] = useState<RequestResult | null>(data.state ? { state: data.state, reference: data.reference, reason: data.reason } : null);
  const [typed, setTyped] = useState({ email: "", phone: "" });
  const [sending, setSending] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [notNow, setNotNow] = useState("");

  const recipient = data.recipient && pickConsent({ text: data.recipient, version: "", texts: data.recipients }, language).text;
  const consent = data.consent && pickConsent(data.consent, language);
  const reachable = data.asks.length === 0 || data.asks.some((field) => typed[field].trim() !== "");
  const ready = reachable && !pending && !sending;

  const send = async () => {
    if (!ready) return;
    setSending(true);
    setTrouble(null);
    setNotNow("");
    const contact = Object.fromEntries(data.asks.map((field) => [field, typed[field].trim()]).filter(([, value]) => value));
    try {
      const answer = await onSend({
        language,
        ...(Object.keys(contact).length ? { contact } : {}),
        ...(data.consent ? { consent: true as const, consent_version: data.consent.version } : {}),
        ...(typeof location !== "undefined" ? { page: location.pathname.slice(0, 300) } : {}),
      });
      if (answer.state === "later") setNotNow(answer.reason ?? human.failed);
      else setResult(answer);
    } catch (error) {
      setTrouble(troubleOf(error));
    }
    setSending(false);
  };

  return (
    <form
      className={BLOCK_CARD}
      data-block="request_confirm"
      data-state={result?.state ?? "open"}
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <p className="font-medium">{copy.title}</p>
      {data.about ? <p className="text-xs text-muted-foreground">{data.about}</p> : null}
      <blockquote className="mt-2 whitespace-pre-line break-words border-s-2 ps-3">{data.text}</blockquote>
      {recipient || data.contact.length > 0 ? (
        <dl className="mt-2 space-y-0.5 text-xs text-muted-foreground">
          {recipient ? <div className="flex gap-1"><dt>{copy.to}:</dt><dd>{recipient}</dd></div> : null}
          {data.contact.length > 0 ? <div className="flex gap-1"><dt>{copy.replyTo}:</dt><dd>{data.contact.join(", ")}</dd></div> : null}
        </dl>
      ) : null}
      {result ? (
        <p role="status" className="mt-3 flex items-start gap-1 text-muted-foreground">
          {result.state === "sent" ? <Check className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> : <X className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />}
          <span>{result.state === "sent" ? human.sent : (result.reason ?? human.failed)}{result.reference ? ` (${result.reference})` : ""}</span>
        </p>
      ) : (
        <>
          {data.asks.length > 0 ? (
            <div className="mt-3 grid gap-2">
              <p className="text-xs text-muted-foreground">{copy.ask}</p>
              {data.asks.map((field) => (
                <Input
                  key={field}
                  aria-label={human[field]}
                  placeholder={human[field]}
                  type={field === "email" ? "email" : "tel"}
                  autoComplete={field === "email" ? "email" : "tel"}
                  maxLength={field === "email" ? 254 : 32}
                  value={typed[field]}
                  onChange={(event) => setTyped({ ...typed, [field]: event.target.value })}
                />
              ))}
            </div>
          ) : null}
          {consent ? <p className="mt-3 text-xs text-muted-foreground">{copy.agree} {consent.text}</p> : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" disabled={!ready}>{human.send}</Button>
            {data.writeUrl ? (
              <a href={data.writeUrl} className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">{copy.writeYourself}</a>
            ) : null}
            {notNow ? <span role="alert" className="chat-error-text text-xs">{notNow}</span> : null}
            {trouble ? <span role="alert" className="chat-error-text text-xs">{trouble === "outdated" ? copy.outdated : human[trouble]}</span> : null}
          </div>
        </>
      )}
    </form>
  );
}

/**
 * An `AssistantChat` `dataRenderers` entry for `request_confirm`:
 * `{ request_confirm: requestConfirmRenderer((requestId, body) => sendRequest({ ...api, threadId, requestId, body })) }`. Malformed payloads draw nothing.
 */
export function requestConfirmRenderer(send: (requestId: string, body: RequestSend) => Promise<RequestResult>) {
  return function renderRequestConfirm(raw: unknown, props: PartRenderProps): ReactNode {
    const data = readRequestConfirm(raw);
    return data ? <RequestConfirmBlock key={data.id} data={data} onSend={(body) => send(data.id, body)} pending={props.message.status.state === "streaming"} /> : null;
  };
}
