/**
 * How the next dictation runs, and when a language counts as known. One rule in one place, with everything it depends on
 * passed in.
 *
 * The language of a person hardly ever changes, so it is found and then kept: the server hears the first dictations and gives
 * back the text and the language. Once the same language is confirmed often enough the browser listens in it, with live words,
 * at once and free. Somebody who really speaks two languages never gets there, and stays with the server, which is right for them.
 */

/** So many confirmations make a language known. */
export const CONFIRMATIONS = 3;
/** Speech this long is hard to mistake, and counts twice. */
const LONG_SECONDS = 10;

/** What this browser remembers: a language picked in the menu, or one that dictations are finding, with its confirmations. The tag is one that the browser's recogniser accepts (`ru-RU`). */
export type KeptLanguage =
  | { readonly tag: string; readonly by: "picked" }
  | { readonly tag: string; readonly by: "found"; readonly count: number };

const sameLanguage = (a: string, b: string) => a.split("-")[0]?.toLowerCase() === b.split("-")[0]?.toLowerCase();

/** The count after a sure answer of the server. Another language begins it again. An unsure answer is not passed here: it neither adds nor takes away. */
export function confirmLanguage(kept: KeptLanguage | undefined, tag: string, seconds: number): KeptLanguage {
  // The person has decided.
  if (kept?.by === "picked") return kept;
  const before = kept && sameLanguage(kept.tag, tag) ? kept.count : 0;
  return { tag, by: "found", count: Math.min(CONFIRMATIONS, before + (seconds >= LONG_SECONDS ? 2 : 1)) };
}

/** The language with the most confirmations. What was typed adds one, however much was typed: so it is added here and not kept. */
export function leadingLanguage(kept: KeptLanguage | undefined, typed: string | undefined): { readonly tag: string; readonly known: boolean } | undefined {
  if (kept === undefined) return typed === undefined ? undefined : { tag: typed, known: false };
  if (kept.by === "picked") return { tag: kept.tag, known: true };
  const count = kept.count + (typed !== undefined && sameLanguage(kept.tag, typed) ? 1 : 0);
  return { tag: kept.tag, known: count >= CONFIRMATIONS };
}

export interface DictationFacts {
  /** The browser has a recogniser. */
  readonly browser: boolean;
  /** The server writes a recording down, says that it can now, and this browser can record. */
  readonly server: boolean;
  /** The server has refused for now: the person's share is used up. */
  readonly resting?: boolean;
  readonly kept?: KeptLanguage | undefined;
  /** The language of what the person typed in this chat, when it is clear. */
  readonly typed?: string | undefined;
  /** The best guess from the browser and the page: what was used before the server could help. */
  readonly guessed: string;
}

export type DictationPlan =
  | { readonly way: "browser"; readonly language: string }
  /** `language`: only a picked one, which is an order. Without it the server finds the language. */
  | { readonly way: "server"; readonly language?: string };

/**
 * Picked by hand, or confirmed often enough: the browser. Else the server hears it. While the server rests the browser takes
 * the likeliest language; without the server it takes the kept or guessed one, as it always did. Without a recogniser every
 * dictation goes to the server. `null`: there is no way to dictate.
 */
export function nextDictation({ browser, server, resting = false, kept, typed, guessed }: DictationFacts): DictationPlan | null {
  if (!server) return browser ? { way: "browser", language: kept?.tag ?? guessed } : null;
  if (!browser) return kept?.by === "picked" ? { way: "server", language: kept.tag } : { way: "server" };
  const leading = leadingLanguage(kept, typed);
  if (leading?.known) return { way: "browser", language: leading.tag };
  return resting ? { way: "browser", language: leading?.tag ?? guessed } : { way: "server" };
}
