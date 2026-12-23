import { sharedSlot } from "./shared-state";

/** What a button on the page asks about: "Ask about this car". */
export interface AskSubject {
  /** What the person calls it ("Opel Meriva 2003"): shown above the composer and told to the model. */
  label: string;
  /** A word for the sort of thing (`vehicle`, `listing`): lower case, digits and underscores. */
  kind?: string;
  /**
   * Keys added to the turn's context while the subject stands, for the tools: `{ car: "opel-meriva-2003" }`. The chat kind declares
   * them, and lists them in `transient_context`: else the server keeps the last one on the thread after the subject is gone.
   */
  context?: Readonly<Record<string, unknown>>;
}

export interface AskInput {
  subject?: AskSubject;
  /** The question. Absent: the chat opens on the subject and the person writes their own. */
  prompt?: string;
  /** Send the question at once (default), or leave it in the field to be changed. */
  send?: boolean;
}

export interface PendingAsk {
  text: string;
  send: boolean;
  /** Where it was asked, for a question about a subject; elsewhere it means something else. */
  path: string | null;
}

interface Slot {
  pending: PendingAsk | null;
  subject: (AskSubject & { path: string }) | null;
  listeners: Set<() => void>;
  openers: Set<() => void>;
}

const slot = sharedSlot("asked", (): Slot => ({ pending: null, subject: null, listeners: new Set(), openers: new Set() }));

const here = (): string => (typeof window === "undefined" ? "" : window.location.pathname);
const emit = () => slot.listeners.forEach((listener) => listener());

/**
 * Hand a question, or a thing to talk about, to the assistant from anywhere on the page. The assistant opens by itself
 * (`AssistantFrame` with `onOpenChange`). A string is a question, sent at once. Asking again before the chat is up keeps the last.
 */
export function askAssistant(ask: string | AskInput): void {
  const { subject, prompt, send = true } = typeof ask === "string" ? ({ prompt: ask } as AskInput) : ask;
  const text = prompt?.trim();
  const label = subject?.label.replace(/\s+/g, " ").trim().slice(0, 200);
  if (!text && !label) return;
  slot.pending = text ? { text, send, path: label ? here() : null } : null;
  if (subject && label) slot.subject = { ...subject, label, path: here() };
  emit();
  slot.openers.forEach((open) => open());
}

/** The question waiting for the composer; `null` once taken, or on another page than it was asked on. */
export function pendingAsk(): PendingAsk | null {
  const { pending } = slot;
  return pending && (pending.path === null || pending.path === here()) ? pending : null;
}

export function takePendingAsk(): void {
  slot.pending = null;
  emit();
}

/** What the person asked about on this page: until they press ×, ask about something else, or go to another page. */
export function askedSubject(): AskSubject | null {
  const { subject } = slot;
  return subject && subject.path === here() ? subject : null;
}

export function clearAskedSubject(): void {
  slot.subject = null;
  emit();
}

export function subscribeAsked(listener: () => void): () => void {
  slot.listeners.add(listener);
  return () => void slot.listeners.delete(listener);
}

/** The panel that opens when somebody asks. */
export function onAsk(open: () => void): () => void {
  slot.openers.add(open);
  return () => void slot.openers.delete(open);
}
