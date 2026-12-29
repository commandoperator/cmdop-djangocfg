/**
 * The language of a typed text, by its script alone, and only when that is clear.
 *
 * Latin says nothing (fifty languages share it), Arabic and Devanagari are shared too, and Cyrillic is not always
 * Russian: a wrong guess here makes dictation deaf, while "not known" costs one recording. So everything doubtful is
 * `undefined`. The answer is an ISO 639-1 code.
 */

/** Scripts that one language has to itself, among those that dictation offers. The number: how many letters make it clear. */
const OWN_SCRIPT: readonly (readonly [RegExp, string, number])[] = [
  [/\p{Script=Hangul}/gu, "ko", 4],
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/gu, "ja", 4],
  [/\p{Script=Greek}/gu, "el", 6],
  [/\p{Script=Thai}/gu, "th", 6],
  [/\p{Script=Georgian}/gu, "ka", 6],
  [/\p{Script=Armenian}/gu, "hy", 6],
  [/\p{Script=Khmer}/gu, "km", 6],
  [/\p{Script=Lao}/gu, "lo", 6],
  [/\p{Script=Sinhala}/gu, "si", 6],
  [/\p{Script=Tamil}/gu, "ta", 6],
  [/\p{Script=Telugu}/gu, "te", 6],
  [/\p{Script=Kannada}/gu, "kn", 6],
  [/\p{Script=Malayalam}/gu, "ml", 6],
  [/\p{Script=Gujarati}/gu, "gu", 6],
];

const LETTER = /[\p{L}\p{M}]/gu;
const HAN = /\p{Script=Han}/gu;
const CYRILLIC = /\p{Script=Cyrillic}/gu;
/** A long paste says no more than its beginning. */
const ENOUGH = 600;

const count = (text: string, what: RegExp) => text.match(what)?.length ?? 0;

/** Words that only Russian spells so: its neighbours write "што", "скільки", "колко", "яҡшы". */
const RUSSIAN_WORDS = new Set("что это сколько только когда если почему есть можно нужен нужна здравствуйте пожалуйста".split(" "));
/** Words that Russian shares with a neighbour, but only with one that has no ы, э or ё (Bulgarian, Serbian). */
const SHARED_WORDS = new Set("и в как или нет где".split(" "));

function cyrillic(text: string): string | undefined {
  const lower = text.toLowerCase();
  if (/[їєґ]/.test(lower) && !/[ыэёў]/.test(lower)) return "uk";
  if (/[ђћ]/.test(lower)) return "sr";
  // Any other letter that Russian does not have: a dozen languages, not to be told apart here.
  if (/[^\u0430-\u044f\u0451]/.test((lower.match(CYRILLIC) ?? []).join(""))) return undefined;
  const words = lower.match(/[\u0430-\u044f\u0451]+/g) ?? [];
  if (words.some((word) => RUSSIAN_WORDS.has(word))) return "ru";
  // Belarusian writes "і" and "ў", Kyrgyz has no such short words: neither passes both halves.
  return /[ыэё]/.test(lower) && words.some((word) => SHARED_WORDS.has(word)) ? "ru" : undefined;
}

export function languageOfScript(text: string): string | undefined {
  // Addresses are Latin in every language, and prove nothing.
  const said = text.slice(0, ENOUGH).replace(/\S*(?:https?:|www\.|@)\S*/g, " ");
  const letters = count(said, LETTER);
  if (letters === 0) return undefined;
  // Half of the letters: a Korean sentence may carry an English product's name, an English one a Korean name.
  const clear = (found: number, least: number) => found >= least && found * 2 >= letters;

  const kana = count(said, OWN_SCRIPT[1]![0]);
  const han = count(said, HAN);
  // Japanese writes both together; Han alone is Chinese only when it is long enough that Japanese would have shown some kana.
  if (kana >= 2 && clear(kana + han, 4)) return "ja";
  if (kana === 0 && clear(han, 6)) return "zh";
  for (const [script, language, least] of OWN_SCRIPT) if (clear(count(said, script), least)) return language;
  return clear(count(said, CYRILLIC), 5) ? cyrillic(said) : undefined;
}
