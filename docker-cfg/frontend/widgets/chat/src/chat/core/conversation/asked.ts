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
  /** Name of the AssistantHostProvider. Omit for the original, unnamed assistant. */
  to?: string;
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
  frames: Set<() => void>;
  composers: Set<() => void>;
}

const slots = sharedSlot("asked-by-name", () => new Map<string, Slot>());
const here = (): string => (typeof window === "undefined" ? "" : window.location.pathname);
function slotFor(to = ""): Slot {
  let slot = slots.get(to);
  if (!slot) {
    slot = { pending: null, subject: null, listeners: new Set(), openers: new Set(), frames: new Set(), composers: new Set() };
    slots.set(to, slot);
  }
  return slot;
}
function release(to: string, slot: Slot) {
  if (slot.pending || slot.subject || slot.frames.size || slot.composers.size || slot.listeners.size || slot.openers.size) return;
  if (slots.get(to) === slot) slots.delete(to);
}

function emit(slot: Slot) {
  slot.listeners.forEach((listener) => listener());
  slot.composers.forEach((listener) => listener());
}

function ambiguous(slot: Slot): boolean {
  return slot.frames.size > 1 || slot.composers.size > 1;
}

function listen(to: string, kind: "frames" | "composers" | "listeners" | "openers", listener: () => void) {
  const slot = slotFor(to);
  slot[kind].add(listener);
  if (ambiguous(slot) && (slot.pending || slot.subject)) {
    slot.pending = slot.subject = null;
    emit(slot);
  }
  return () => {
    slot[kind].delete(listener);
    release(to, slot);
  };
}

/** Open one assistant with a question or subject. A string sends at once to the unnamed assistant. */
export function askAssistant(ask: string | AskInput): void {
  const { to, subject, prompt, send = true } = typeof ask === "string" ? ({ prompt: ask } as AskInput) : ask;
  const text = prompt?.trim();
  const label = subject?.label.replace(/\s+/g, " ").trim().slice(0, 200);
  if (!text && !label) return;
  const slot = slotFor(to);
  if (ambiguous(slot)) {
    console.warn("More than one assistant has this address. Give each AssistantHostProvider a different name and set askAssistant({ to }).");
    return;
  }
  slot.pending = text ? { text, send, path: label ? here() : null } : null;
  if (subject && label) slot.subject = { ...subject, label, path: here() };
  emit(slot);
  slot.frames.forEach((open) => open());
  slot.openers.forEach((open) => open());
}

export function pendingAsk(to = ""): PendingAsk | null {
  const pending = slots.get(to)?.pending;
  return pending && (pending.path === null || pending.path === here()) ? pending : null;
}

export function takePendingAsk(to = ""): void {
  const slot = slots.get(to);
  if (!slot?.pending) return;
  slot.pending = null;
  emit(slot);
  release(to, slot);
}

/** The subject belongs to this assistant and the path where it was chosen. */
export function askedSubject(to = ""): AskSubject | null {
  const subject = slots.get(to)?.subject;
  return subject && subject.path === here() ? subject : null;
}

export function clearAskedSubject(to = ""): void {
  const slot = slots.get(to);
  if (!slot?.subject) return;
  slot.subject = null;
  emit(slot);
  release(to, slot);
}

export function subscribeAsked(listener: () => void, to = "", part: "listeners" | "composers" = "listeners"): () => void {
  return listen(to, part, listener);
}

export function onAsk(open: () => void, to = "", part: "openers" | "frames" = "openers"): () => void {
  return listen(to, part, open);
}
