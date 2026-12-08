/**
 * Object blocks: a reply shows things the site sells or lists (a car, a listing, a plan) as rows, not as text or JSON.
 *
 * Two `data` kinds, drawn by the package with no host code:
 * - `object`: one `ObjectCard`;
 * - `objects`: `{ title?, items | ids, more? }`, at most five rows and a "Show all" link.
 *
 * A payload is stored with the thread and drawn again on reload. Inline `items` freeze price and photo at the time of the
 * answer, so a host with an API sends `ids` instead and resolves them at draw time (`ObjectsCapability.resolve`). An id
 * the resolver does not return is not drawn (unpublished, sold).
 *
 * The parsers take `unknown` and return `null` for a malformed payload, so the block draws nothing rather than a broken card.
 * The same shapes are the Python models in `django_llm/agent/chat/objects.py`; `objects.fixture.json` holds both to one example.
 */

export const OBJECT_KINDS = ["object", "objects"] as const;
export type ObjectKind = (typeof OBJECT_KINDS)[number];
export const isObjectKind = (kind: string): kind is ObjectKind => (OBJECT_KINDS as readonly string[]).includes(kind);

/** The most rows `objects` draws; the rest is behind "Show all". */
export const OBJECTS_MAX_ROWS = 5;
/** The most facts a card carries; the row shows the first three. */
export const OBJECT_MAX_FACTS = 6;

export interface ObjectPrice {
  readonly amount: number;
  /** ISO 4217. */
  readonly currency: string;
  /** The same price in US dollars, shown small beside it (a site that lists in IDR or EUR). */
  readonly usd?: number;
  /** A rent: "/mo" or "/yr" after the price. */
  readonly period?: "month" | "year";
  /** Formatted by the host in advance; used when the host has no `formatPrice`. */
  readonly text?: string;
}

export interface ObjectFact {
  readonly label: string;
  readonly value: string;
}

export interface ObjectBadge {
  readonly label: string;
  readonly tone?: "good" | "neutral" | "warn";
}

export interface ObjectCard {
  /** For the agent's next tool call and the resolver; never shown. */
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
  /** A path of the site (opens in place) or an https address. */
  readonly href?: string;
  readonly image?: { readonly src: string; readonly alt?: string };
  /** Absent for "price on request": the host says so with a `badge`. */
  readonly price?: ObjectPrice;
  readonly facts?: readonly ObjectFact[];
  readonly badge?: ObjectBadge;
}

export interface ObjectsMore {
  readonly href: string;
  readonly label?: string;
}

/** `items` drawn as sent, or `ids` the host resolves at draw time. */
export type ObjectsPayload =
  | { readonly title?: string; readonly items: readonly ObjectCard[]; readonly more?: ObjectsMore }
  | { readonly title?: string; readonly ids: readonly string[]; readonly more?: ObjectsMore };

/**
 * The host's side of object blocks. Absent: inline `items` are drawn, `ids` draw nothing, prices go through `Intl`.
 * Passed like any capability: `<AssistantChat capabilities={{ objects: { resolve, formatPrice } }} />`.
 */
export interface ObjectsCapability {
  /**
   * Today's cards for the ids, in any order. An id left out (sold, unpublished, revoked) draws one muted "No longer available"
   * line in its place; a rejected promise draws one "Couldn't load this list" line for the block.
   *
   * Results are kept for `cacheMs` per resolve function, so redrawing a thread or reopening the panel does not fetch again.
   * Memoize the function (`useCallback`) and make a new one when its answers change, such as for another signed-in user:
   * a new function starts an empty cache.
   */
  readonly resolve?: (ids: readonly string[], kind: ObjectKind) => Promise<readonly ObjectCard[]>;
  /** How long a resolved list is reused, in ms. Default `OBJECTS_CACHE_MS` (5 minutes); `0` asks every time. */
  readonly cacheMs?: number;
  /** The price in the site's chosen currency and rate, at draw time. `undefined` falls back to `price.text`, then `Intl`. */
  readonly formatPrice?: (price: ObjectPrice) => string | undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown, max = 300): string | undefined => {
  if (typeof value !== "string") return undefined;
  const flat = value.replace(/\s+/g, " ").trim();
  return flat === "" ? undefined : flat.slice(0, max);
};
const amount = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined);

function readPrice(raw: unknown): ObjectPrice | undefined {
  if (!isRecord(raw)) return undefined;
  const value = amount(raw.amount);
  const currency = typeof raw.currency === "string" && /^[A-Za-z]{3}$/.test(raw.currency) ? raw.currency.toUpperCase() : undefined;
  // A missing or zero price is "price on request": no price at all, never "0".
  if (value === undefined || currency === undefined) return undefined;
  const usd = amount(raw.usd);
  const period = raw.period === "month" || raw.period === "year" ? raw.period : undefined;
  const shown = text(raw.text, 60);
  return { amount: value, currency, ...(usd !== undefined && currency !== "USD" ? { usd } : {}), ...(period ? { period } : {}), ...(shown ? { text: shown } : {}) };
}

export function readObjectCard(raw: unknown): ObjectCard | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === "number" ? String(raw.id) : text(raw.id, 128);
  const title = text(raw.title, 200);
  if (id === undefined || title === undefined) return null;
  const subtitle = text(raw.subtitle, 200);
  const href = text(raw.href, 2048);
  const image = isRecord(raw.image) && text(raw.image.src, 2048) ? { src: text(raw.image.src, 2048)!, ...(text(raw.image.alt) ? { alt: text(raw.image.alt)! } : {}) } : undefined;
  const price = readPrice(raw.price);
  const facts: ObjectFact[] = [];
  for (const fact of Array.isArray(raw.facts) ? raw.facts : []) {
    if (!isRecord(fact)) continue;
    const label = text(fact.label, 60);
    const value = typeof fact.value === "number" ? String(fact.value) : text(fact.value, 80);
    if (label !== undefined && value !== undefined) facts.push({ label, value });
    if (facts.length === OBJECT_MAX_FACTS) break;
  }
  const badgeLabel = isRecord(raw.badge) ? text(raw.badge.label, 40) : undefined;
  const tone = isRecord(raw.badge) && (raw.badge.tone === "good" || raw.badge.tone === "neutral" || raw.badge.tone === "warn") ? raw.badge.tone : undefined;
  return {
    id,
    title,
    ...(subtitle ? { subtitle } : {}),
    ...(href ? { href } : {}),
    ...(image ? { image } : {}),
    ...(price ? { price } : {}),
    ...(facts.length ? { facts } : {}),
    ...(badgeLabel ? { badge: { label: badgeLabel, ...(tone ? { tone } : {}) } } : {}),
  };
}

function readMore(raw: unknown): ObjectsMore | undefined {
  if (!isRecord(raw)) return undefined;
  const href = text(raw.href, 2048);
  if (href === undefined) return undefined;
  const label = text(raw.label, 60);
  return label ? { href, label } : { href };
}

/** `object` is one card; `objects` a list. Both also take `{ ids }`. `null`: nothing to draw. */
export function readObjects(kind: ObjectKind, raw: unknown): ObjectsPayload | null {
  if (!isRecord(raw)) return null;
  if (kind === "object") {
    if (typeof raw.ids === "undefined" && typeof raw.id !== "undefined") {
      const card = readObjectCard(raw);
      return card ? { items: [card] } : null;
    }
  }
  const title = text(raw.title, 200);
  const more = readMore(raw.more);
  const head = { ...(title ? { title } : {}), ...(more ? { more } : {}) };
  const limit = kind === "object" ? 1 : 50;
  if (Array.isArray(raw.ids)) {
    const ids = raw.ids.map((id) => (typeof id === "number" ? String(id) : text(id, 128))).filter((id): id is string => id !== undefined);
    const unique = [...new Set(ids)].slice(0, limit);
    return unique.length ? { ...head, ids: unique } : null;
  }
  const items = (Array.isArray(raw.items) ? raw.items : []).map(readObjectCard).filter((card): card is ObjectCard => card !== null).slice(0, limit);
  return items.length ? { ...head, items } : null;
}

/** The price as the reader should see it: the host's formatter, then the host's text, then `Intl` in `locale`. */
export function priceText(price: ObjectPrice, locale: string | undefined, formatPrice?: ObjectsCapability["formatPrice"]): string {
  const fromHost = formatPrice?.(price);
  if (fromHost) return fromHost;
  if (price.text) return price.text;
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: price.currency, maximumFractionDigits: price.amount >= 1000 ? 0 : 2 }).format(price.amount);
  } catch {
    return `${price.amount} ${price.currency}`;
  }
}

/** The small US dollar figure beside a price in another currency; `undefined` when the host formats prices itself. */
export function usdText(price: ObjectPrice, locale: string | undefined, formatPrice?: ObjectsCapability["formatPrice"]): string | undefined {
  if (price.usd === undefined || formatPrice?.(price)) return undefined;
  return new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(price.usd);
}
