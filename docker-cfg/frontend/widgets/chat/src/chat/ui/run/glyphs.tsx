import { AlertTriangle, CircleSlash, FileText, Globe, Hourglass, Mail, Pencil, ReceiptText, Search, Share2, ShieldCheck, Wrench, XCircle } from "lucide-react";
import type { ComponentType } from "react";

import { stepVerb, type RunVerbWord } from "../../core/run/phrase";
import { isLoudFailure, isNotRead } from "../../core/run/place";
import type { RunStep } from "../../core/run/view";

export type Icon = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

/** A site is a globe. Its own icon would tell it who reads, and lets a page wear a bank's sign beside our words. */
const PLACE_ICONS: Readonly<Record<string, Icon>> = { search: Search, site: Globe, document: FileText, record: ReceiptText, letter: Mail };

const VERB_ICONS: Readonly<Record<RunVerbWord, Icon>> = { read: FileText, search: Search, write: Pencil, prepare: Pencil, think: Hourglass, other: Wrench };

const KIND_ICONS: Readonly<Record<string, Icon>> = {
  approval: ShieldCheck,
  guardrail: ShieldCheck,
  handoff: Share2,
  source: FileText,
  error: AlertTriangle,
};

const known = (icons: Readonly<Record<string, Icon>>, key: string | undefined): Icon | undefined => (key !== undefined && Object.hasOwn(icons, key) ? icons[key] : undefined);

function iconOf(step: RunStep): Icon {
  if (isNotRead(step)) return CircleSlash;
  if (isLoudFailure(step)) return XCircle;
  const place = known(PLACE_ICONS, step.meta.place?.kind);
  if (place !== undefined) return place;
  return step.kind === "tool" || step.kind === "reasoning" ? VERB_ICONS[stepVerb(step)] : (known(KIND_ICONS, step.kind) ?? Wrench);
}

/** One small icon per step: where it went, else the kind of work, or a mark that it failed or did not open. */
export function StepIcon({ step, icon }: { step: RunStep; /** For a kind that only the list shows. */ icon?: Icon }) {
  const Icon = icon ?? iconOf(step);
  return <Icon className="chat-run-icon" aria-hidden />;
}

/** The mark of a page that did not open, for the words beside a line that says what was read. */
export function NotReadIcon() {
  return <CircleSlash className="chat-run-icon" aria-hidden />;
}
