import { Check } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button, Input } from "@djangocfg/ui-core/components";

import { useChatCopy, useChatLanguage } from "../../i18n";
import type { PartRenderProps } from "../primitives";
import { pickConsent, readRequestHuman, type LeadField, type LeadForm, type RequestHumanPayload } from "./payload";
import { BLOCK_CARD } from "./style";

export interface RequestHumanBlockProps {
  readonly data: RequestHumanPayload;
  /** Send the form (never as a chat message). Reject with an error carrying `code` (`rate_limited`, `invalid` ...) to show it. */
  readonly onSubmit: (form: LeadForm) => Promise<unknown>;
  /** The answer that carries the card is still streaming: Send waits for it to end. */
  readonly pending?: boolean;
}

const INPUT: Record<Exclude<LeadField, "note">, { type: string; autoComplete: string }> = {
  name: { type: "text", autoComplete: "name" },
  email: { type: "email", autoComplete: "email" },
  phone: { type: "tel", autoComplete: "tel" },
};

/**
 * "Talk to a person" (django-cfg `request_human`): the summary for the team, a contact form, the site's own consent text (from the server, in the
 * site's language) and Send. The form goes to `onSubmit`, never into the conversation. A card stored as sent (`state: "sent"`) shows only that.
 */
export function RequestHumanBlock({ data, onSubmit, pending = false }: RequestHumanBlockProps) {
  const copy = useChatCopy().blocks.human;
  const bundled = useChatLanguage();
  // The chat's own words fall back to English for a language it has no dictionary for; the site's consent may still have that language.
  const language = bundled === "en" && typeof document !== "undefined" ? document.documentElement.lang || bundled : bundled;
  const consent = pickConsent(data.consent, language);
  const [values, setValues] = useState<Record<LeadField, string>>({ name: "", email: "", phone: "", note: "" });
  const [agreed, setAgreed] = useState(false);
  const [state, setState] = useState<"open" | "sending" | "sent" | "failed" | "limited" | "invalid">(data.state === "sent" ? "sent" : "open");

  if (state === "sent") {
    return (
      <div className={BLOCK_CARD} data-block="request_human" data-state="sent">
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <Check className="size-3.5" aria-hidden="true" /> {copy.sent}
        </span>
      </div>
    );
  }

  const reachable = values.email.trim() !== "" || values.phone.trim() !== "";
  const ready = agreed && reachable && !pending && state !== "sending";
  const send = async () => {
    if (!ready) return;
    setState("sending");
    const form: LeadForm = {
      consent: true,
      consent_version: data.consent.version,
      ...(consent.language ? { consent_language: consent.language } : {}),
      ...(typeof location !== "undefined" ? { page: location.pathname.slice(0, 300) } : {}),
    };
    for (const field of data.fields) if (values[field].trim()) form[field] = values[field].trim();
    try {
      await onSubmit(form);
      setState("sent");
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      setState(code === "rate_limited" ? "limited" : code === "invalid" ? "invalid" : "failed");
    }
  };

  return (
    <form
      className={BLOCK_CARD}
      data-block="request_human"
      data-state={state}
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <p className="font-medium">{copy.title}</p>
      {data.summary ? <p className="mt-1 text-muted-foreground">{data.summary}</p> : null}
      <div className="mt-3 grid gap-2">
        {data.fields.map((field) =>
          field === "note" ? (
            <textarea
              key={field}
              aria-label={copy.note}
              placeholder={copy.note}
              maxLength={1000}
              rows={2}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              value={values.note}
              onChange={(event) => setValues({ ...values, note: event.target.value })}
            />
          ) : (
            <Input
              key={field}
              aria-label={copy[field]}
              placeholder={copy[field]}
              type={INPUT[field].type}
              autoComplete={INPUT[field].autoComplete}
              maxLength={field === "phone" ? 32 : field === "email" ? 254 : 120}
              value={values[field]}
              onChange={(event) => setValues({ ...values, [field]: event.target.value })}
            />
          ),
        )}
      </div>
      <label className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
        <input type="checkbox" className="mt-0.5" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
        <span>{consent.text}</span>
      </label>
      <div className="mt-3 flex items-center gap-2">
        <Button type="submit" size="sm" disabled={!ready}>{copy.send}</Button>
        {state === "failed" ? <span role="alert" className="chat-error-text text-xs">{copy.failed}</span> : null}
        {state === "limited" ? <span role="alert" className="chat-error-text text-xs">{copy.limited}</span> : null}
        {state === "invalid" ? <span role="alert" className="chat-error-text text-xs">{copy.invalid}</span> : null}
      </div>
    </form>
  );
}

/**
 * An `AssistantChat` `dataRenderers` entry for `request_human`, called as `(data, props)`:
 * `{ request_human: requestHumanRenderer((form) => submitLead({ ...api, threadId, form })) }`. It returns the same component type every render, so
 * what the visitor typed survives the re-renders of a streaming answer. Malformed payloads draw nothing.
 */
export function requestHumanRenderer(submit: (form: LeadForm) => Promise<unknown>) {
  return function renderRequestHuman(raw: unknown, props: PartRenderProps): ReactNode {
    const data = readRequestHuman(raw);
    return data ? <RequestHumanBlock data={data} onSubmit={submit} pending={props.message.status.state === "streaming"} /> : null;
  };
}
