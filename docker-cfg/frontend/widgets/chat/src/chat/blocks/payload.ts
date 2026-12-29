/**
 * The payloads of the interactive blocks, one parser each.
 *
 * Each takes `unknown` and returns `null` for a malformed payload, so the renderer draws nothing rather than a broken card (the rule of `ui/renderers/data.tsx`).
 * These shapes are the wire contract a backend emits as a `data` part with the matching `kind`.
 */

import { BLOCK_KINDS } from "../core";

export { BLOCK_KINDS };
export type BlockKind = (typeof BLOCK_KINDS)[number];

export interface AskOption {
  /** What is sent back as the answer. */
  readonly label: string;
  readonly description?: string;
}

/** A question the agent needs answered: pick one option, and/or type a free answer. */
export interface AskPayload {
  readonly question?: string;
  readonly options: readonly AskOption[];
  /** Allow a typed answer beside the options. A string is the field's placeholder. Always on when there are no options. */
  readonly other: boolean | string;
}

export interface ApprovalChange {
  readonly path: string;
  readonly from?: string;
  readonly to: string;
}

/** A proposed change that waits for Apply. */
export interface ApprovalPayload {
  readonly summary: string;
  readonly changes: readonly ApprovalChange[];
}

export interface ChangedItem {
  readonly label: string;
  readonly href?: string;
}

/** A change that already happened: what it was and what it touched. */
export interface ChangesPayload {
  readonly title: string;
  readonly items: readonly ChangedItem[];
  /** Show an Undo button. Which action it takes is the host's (`onAnswer`), or a message by default. */
  readonly undoable: boolean;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const text = (value: unknown): string | undefined => (typeof value === "string" && value.trim() !== "" ? value : undefined);

export function readAsk(data: unknown): AskPayload | null {
  if (!isObject(data)) return null;
  const options: AskOption[] = [];
  for (const raw of Array.isArray(data.options) ? data.options : []) {
    const label = typeof raw === "string" ? text(raw) : isObject(raw) ? text(raw.label) : undefined;
    if (label === undefined) continue;
    const description = isObject(raw) ? text(raw.description) : undefined;
    options.push({ label, ...(description ? { description } : {}) });
  }
  const other = typeof data.other === "string" ? data.other : data.other === true;
  const question = text(data.question);
  if (options.length === 0 && other === false && question === undefined) return null;
  return { ...(question ? { question } : {}), options, other: options.length === 0 ? other || true : other };
}

export function readApproval(data: unknown): ApprovalPayload | null {
  if (!isObject(data)) return null;
  const summary = text(data.summary);
  if (summary === undefined) return null;
  const changes: ApprovalChange[] = [];
  for (const raw of Array.isArray(data.changes) ? data.changes : []) {
    if (!isObject(raw)) continue;
    const path = text(raw.path);
    const to = text(raw.to);
    if (path === undefined || to === undefined) continue;
    const from = text(raw.from);
    changes.push({ path, to, ...(from ? { from } : {}) });
  }
  return { summary, changes };
}

/** http(s) and same-origin paths only: an item link is a URL the model chose. */
function safeHref(value: unknown): string | undefined {
  const url = text(value);
  if (url === undefined) return undefined;
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  try {
    return ["http:", "https:"].includes(new URL(url).protocol) ? url : undefined;
  } catch {
    return undefined;
  }
}

export function readChanges(data: unknown): ChangesPayload | null {
  if (!isObject(data)) return null;
  const title = text(data.title);
  if (title === undefined) return null;
  const items: ChangedItem[] = [];
  for (const raw of Array.isArray(data.items) ? data.items : []) {
    const label = typeof raw === "string" ? text(raw) : isObject(raw) ? text(raw.label) : undefined;
    if (label === undefined) continue;
    const href = isObject(raw) ? safeHref(raw.href) : undefined;
    items.push({ label, ...(href ? { href } : {}) });
  }
  return { title, items, undoable: isObject(data) && data.undoable === true };
}

/**
 * What an approval or an undo says to the agent. Fixed English, not the UI language: the reply is for the agent's prompt, which a host writes once (`Apply: <summary>`),
 * and a reader's locale must not change what the agent is asked to recognise. The buttons and the confirmations on screen are translated; this is not.
 */
export const BLOCK_REPLY = { apply: "Apply", dismiss: "Dismiss", undo: "Undo" } as const;


export type LeadField = "name" | "email" | "phone" | "note";
const LEAD_FIELDS: readonly LeadField[] = ["name", "email", "phone", "note"];

/** "Talk to a person" (django-cfg `request_human`): the model's summary for the team and the site's consent text, versioned. */
export interface RequestHumanPayload {
  readonly summary: string;
  /** `texts`: the same consent per language (`en`, `pt-BR`); `text` is for a language that is not there. */
  readonly consent: { readonly text: string; readonly version: string; readonly texts?: Readonly<Record<string, string>> };
  readonly fields: readonly LeadField[];
  /** `"sent"` once the server stored the request (a reloaded thread). */
  readonly state?: "sent";
}

/** What the card sends to `POST threads/<id>/handoff/`. Contact goes here only, never into a message. */
export interface LeadForm {
  name?: string;
  email?: string;
  phone?: string;
  note?: string;
  consent: true;
  consent_version: string;
  /** Which of the consent `texts` was on the card. */
  consent_language?: string;
  /** Path of the page the form was sent from, without its query. */
  page?: string;
}

const onlyTexts = (raw: Record<string, unknown>): Record<string, string> =>
  Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].trim() !== ""));

/** The consent in the page's language: the exact one (`pt-BR`), its base (`pt`), another variant of it, else the default text (`language` is then absent). */
export function pickConsent({ text, texts = {} }: { readonly text: string; readonly version?: string; readonly texts?: Readonly<Record<string, string>> }, language: string): { text: string; language?: string } {
  const wanted = language.toLowerCase();
  const base = wanted.split("-")[0];
  const find = (match: (key: string) => boolean) => Object.keys(texts).find((key) => match(key.toLowerCase()));
  const key = find((k) => k === wanted) ?? find((k) => k === base) ?? find((k) => k.split("-")[0] === base) ?? Object.keys(texts).find((k) => texts[k] === text);
  return key === undefined ? { text } : { text: texts[key] ?? text, language: key };
}

/** A request the assistant wrote and the person sends (django-cfg `offer_request`): nothing has been sent while `state` is absent. */
export interface RequestConfirmPayload {
  readonly id: string;
  /** Exactly what the server sends on the press; the card cannot change it. */
  readonly text: string;
  readonly recipient?: string;
  /** The recipient per language; `recipient` is for a language that is not there. */
  readonly recipients?: Readonly<Record<string, string>>;
  /** The account's email and phone, masked. */
  readonly contact: readonly string[];
  /** What the account lacks: at least one of these is typed on the card. */
  readonly asks: readonly ("email" | "phone")[];
  readonly about?: string;
  readonly consent?: RequestHumanPayload["consent"];
  /** The project's own form, for who would rather write it themselves. */
  readonly writeUrl?: string;
  readonly state?: "sent" | "refused";
  readonly reference?: string;
  readonly reason?: string;
}

/** The press of Send: `POST threads/<id>/requests/<request id>/`. The text is not in it. */
export interface RequestSend {
  contact?: { email?: string; phone?: string };
  consent?: true;
  consent_version?: string;
  language?: string;
  page?: string;
}

/** Only a path of this site or an https address: the link comes from the project, but a card must not carry `javascript:`. */
const safeLink = (raw: unknown): string | undefined => {
  const url = text(raw);
  return url && (/^https:\/\//i.test(url) || /^\/(?![\/\\])/.test(url)) ? url : undefined;
};

/** `null` without an id or a text. */
export function readRequestConfirm(data: unknown): RequestConfirmPayload | null {
  if (!isObject(data)) return null;
  const id = text(data.id);
  const body = text(data.text);
  if (id === undefined || body === undefined) return null;
  const consent = isObject(data.consent) ? data.consent : null;
  const consentText = consent ? text(consent.text) : undefined;
  const version = consent ? text(consent.version) : undefined;
  // The server refuses a press without the agreement it asked for, so a card that cannot show it is not drawn.
  if (consent && (consentText === undefined || version === undefined)) return null;
  const about = isObject(data.about) ? text(data.about.label) : undefined;
  const optional = {
    recipient: text(data.recipient), about, writeUrl: safeLink(data.write_url), reference: text(data.reference), reason: text(data.reason),
  };
  return {
    id,
    text: body,
    contact: Array.isArray(data.contact) ? data.contact.filter((item): item is string => typeof item === "string" && item !== "") : [],
    asks: (["email", "phone"] as const).filter((field) => Array.isArray(data.asks) && data.asks.includes(field)),
    ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== undefined)),
    ...(isObject(data.recipients) ? { recipients: onlyTexts(data.recipients) } : {}),
    ...(consentText !== undefined && version !== undefined
      ? { consent: { text: consentText, version, ...(isObject(consent?.texts) ? { texts: onlyTexts(consent.texts) } : {}) } }
      : {}),
    ...(data.state === "sent" || data.state === "refused" ? { state: data.state } : {}),
  };
}

/** `null` without consent text and version, or without a field to reach the visitor by (email or phone). */
export function readRequestHuman(data: unknown): RequestHumanPayload | null {
  if (!isObject(data) || !isObject(data.consent)) return null;
  const defaultText = text(data.consent.text);
  const version = text(data.consent.version);
  if (defaultText === undefined || version === undefined) return null;
  const asked = Array.isArray(data.fields) ? data.fields : LEAD_FIELDS;
  const fields = LEAD_FIELDS.filter((field) => asked.includes(field));
  if (!fields.includes("email") && !fields.includes("phone")) return null;
  return {
    summary: typeof data.summary === "string" ? data.summary : "",
    consent: { text: defaultText, version, ...(isObject(data.consent.texts) ? { texts: onlyTexts(data.consent.texts) } : {}) },
    fields,
    ...(data.state === "sent" ? { state: "sent" as const } : {}),
  };
}
