/**
 * Which audio, subtitle and quality option to select, as pure functions over the slice of the hls.js instance the menus read.
 * Languages are BCP-47 tags: a request for `pt` finds `pt-BR`, and `pt-BR` finds `pt`.
 */
export interface TrackInfo {
  name: string;
  lang?: string;
  /** `FORCED=YES` of a subtitle rendition. */
  forced?: boolean;
  /** The playlist's `CHARACTERISTICS` (comma separated identifiers). */
  characteristics?: string;
}

/** What a subtitle track is: the whole dialogue, the same for the hard of hearing, only foreign lines, or machine-made. */
export type SubtitleVariant = 'full' | 'sdh' | 'forced' | 'auto';

/** Flag of a rendition that transcribes the dialogue for the hard of hearing (the packager writes it for SDH). */
const SDH_CHARACTERISTIC = 'public.accessibility.transcribes-spoken-dialog';

/** What the host knows beyond the playlist. `machine`: languages whose plain track is machine-made (the playlist cannot say it). */
export interface SubtitleHints {
  machine?: readonly string[];
  /** An explicit viewer pick of `sdh`: it beats `full` of the same language. */
  prefer?: 'sdh' | null;
}

export interface LevelInfo {
  height: number;
  width?: number;
  bitrate?: number;
}

/** Subtitles are off unless asked for; this is the value for "off" in a preference. */
export const SUBTITLES_OFF = 'off';

const base = (tag: string) => tag.toLowerCase().split('-')[0] ?? '';

/** Same language: equal tags, or equal primary subtags when one of them has no region. */
export function sameLanguage(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x === y) return true;
  return base(x) === base(y) && (!x.includes('-') || !y.includes('-'));
}

/** Index of the first track in the wanted language, else -1 (the caller keeps what the playlist chose). */
export function trackIndex(tracks: readonly TrackInfo[], wanted: string | null | undefined): number {
  if (!wanted || wanted === SUBTITLES_OFF) return -1;
  const exact = tracks.findIndex((t) => t.lang?.toLowerCase() === wanted.toLowerCase());
  return exact >= 0 ? exact : tracks.findIndex((t) => sameLanguage(t.lang, wanted));
}

/** The variant of a subtitle rendition, read from the playlist's own attributes, never from its display name. */
export function subtitleVariant(track: TrackInfo, hints?: SubtitleHints): SubtitleVariant {
  if (track.forced) return 'forced';
  if (track.characteristics?.split(',').some((c) => c.trim() === SDH_CHARACTERISTIC)) return 'sdh';
  return hints?.machine?.some((lang) => sameLanguage(lang, track.lang)) ? 'auto' : 'full';
}

/** Lower is better: forced shows only foreign lines, so it comes last and is picked only when nothing else of the language exists. */
const VARIANT_RANK: Record<SubtitleVariant, number> = { full: 0, sdh: 1, auto: 2, forced: 3 };

/** The smallest item of `items` by a lexicographic numeric key (the first wins a tie); `-1` for none. */
function bestBy<T>(items: readonly T[], key: (item: T, index: number) => number[] | null): number {
  let best = -1;
  let bestKey: number[] = [];
  items.forEach((item, index) => {
    const k = key(item, index);
    if (!k) return;
    const i = k.findIndex((n, at) => n !== bestKey[at]);
    if (best < 0 || (i >= 0 && k[i]! < bestKey[i]!)) {
      best = index;
      bestKey = k;
    }
  });
  return best;
}

/**
 * Index of the best subtitle track of a language, else -1: `full`, then `sdh`, then machine-made, then `forced` (an explicit `sdh` pick
 * goes first); an exact tag beats a regional match, then playlist order. A region-less request finds `pt-BR`, and the reverse.
 */
export function subtitleIndex(tracks: readonly TrackInfo[], wanted: string | null | undefined, hints?: SubtitleHints): number {
  if (!wanted || wanted === SUBTITLES_OFF) return -1;
  return bestBy(tracks, (track) => {
    if (!sameLanguage(track.lang, wanted)) return null;
    const variant = subtitleVariant(track, hints);
    const rank = hints?.prefer === 'sdh' && variant === 'sdh' ? -1 : VARIANT_RANK[variant];
    return [rank, track.lang?.toLowerCase() === wanted.toLowerCase() ? 0 : 1];
  });
}

/** A text track of the menu, with the variant the playlist gave it. */
export interface MenuSubtitle {
  id: string;
  language?: string;
  variant: SubtitleVariant;
}

/**
 * The text track a key press turns on: the one the viewer had showing last, else the best for the page language, else the best of
 * the others. Any track that is not `forced` beats a `forced` one anywhere (forced shows only foreign lines); then the page language,
 * then `full`, `sdh`, machine-made. `null` when there is no track.
 */
export function subtitleToTurnOn(tracks: readonly MenuSubtitle[], last: string | null, locale: string): string | null {
  const remembered = tracks.find((t) => t.id === last);
  if (remembered) return remembered.id;
  const at = bestBy(tracks, (t) => [t.variant === 'forced' ? 1 : 0, sameLanguage(t.language, locale) ? 0 : 1, VARIANT_RANK[t.variant]]);
  return at < 0 ? null : tracks[at]!.id;
}

/** "1080p" for the menu; levels without a height are shown by bitrate. */
export function levelLabel(level: LevelInfo): string {
  if (level.height) return `${level.height}p`;
  return level.bitrate ? `${Math.round(level.bitrate / 1000)} kbps` : '?';
}

/** Language tags that say "we do not know the language": the sound is the film's own, but unlabelled. */
const UNLABELLED = new Set(['', 'und', 'zxx', 'mis', 'mul']);

/** Whether a track's language says "we do not know" (`und`, none, `mul`...). */
export const isUnlabelledLanguage = (lang: string | undefined): boolean => UNLABELLED.has((lang ?? '').trim().toLowerCase());

/** A language's name in the viewer's language, capitalised; `undefined` for an unknown tag, an unlabelled one, or one the browser cannot name. */
function languageNameIn(lang: string | undefined, locale: string): string | undefined {
  if (!lang || UNLABELLED.has(lang.toLowerCase())) return undefined;
  try {
    const own = new Intl.DisplayNames([locale], { type: 'language' }).of(lang);
    if (own && own.toLowerCase() !== lang.toLowerCase()) return own.charAt(0).toLocaleUpperCase(locale) + own.slice(1);
  } catch {
    // An invalid tag: the caller falls back to the playlist's name.
  }
  return undefined;
}

const UNLABELLED_TEXT: Record<string, string> = { en: 'Original (unlabelled)', ru: 'Оригинал (без метки)' };
/** A playlist name that is only a code or a rendition directory (`audio_ru`, `ru`, `und`), never shown as is. */
const rawName = (name: string, lang: string) => !name || /^audio_/i.test(name) || name.toLowerCase() === lang.toLowerCase();

/**
 * The menu name of an audio rendition, always human: the language in the viewer's own language when the browser knows it,
 * `Original (unlabelled)` for `und` and for a track with no language, else the playlist's name unless that is a raw code.
 * Never `audio_und` or a bare code while the playlist offers anything better.
 */
export function audioTrackName(track: { label?: string; language?: string }, locale: string): string {
  const name = (track.label ?? '').trim();
  const lang = (track.language?.trim() || name.replace(/^audio_/i, '')).trim();
  if (UNLABELLED.has(lang.toLowerCase())) return UNLABELLED_TEXT[base(locale)] ?? UNLABELLED_TEXT.en!;
  const own = languageNameIn(lang, locale);
  if (own) return own;
  return rawName(name, lang) ? lang : name;
}

/** The viewer-language words that follow a language in the subtitle menu; the host passes its translations. */
export interface SubtitleSuffixes {
  sdh: string;
  forced: string;
  auto: string;
}

/**
 * The menu name of a subtitle track: the language in the viewer's language (the playlist's name when the browser cannot name the tag),
 * then the variant in parentheses, nothing for a full track: `English`, `Russian (forced only)`.
 */
export function subtitleTrackName(track: { name?: string; lang?: string }, variant: SubtitleVariant, locale: string, suffixes: SubtitleSuffixes): string {
  const language = languageNameIn(track.lang, locale) ?? (track.name?.trim() || track.lang || '?');
  return variant === 'full' ? language : `${language} (${suffixes[variant]})`;
}
