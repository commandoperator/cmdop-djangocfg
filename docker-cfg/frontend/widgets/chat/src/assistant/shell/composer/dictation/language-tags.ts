import { toSpeechTag } from '@djangocfg/ui-core/lib/speech-language';

import type { KeptLanguage } from '../../../../chat/core';

/**
 * A language that was found, not picked, is kept under the same key with its confirmations in a private-use subtag (`ru-RU-x-found-2`). It is a valid
 * tag, so every other dictation field that reads the key listens in the same language.
 */
const FOUND = /^(.+)-x-found-(\d)$/;

export const storedOf = (kept: KeptLanguage): string => (kept.by === 'picked' ? kept.tag : `${kept.tag}-x-found-${kept.count}`);

export function keptOf(stored: string): KeptLanguage | undefined {
  const found = FOUND.exec(stored);
  const tag = toSpeechTag(found ? found[1] : stored);
  if (tag === undefined) return undefined;
  return found ? { tag, by: 'found', count: Number(found[2]) } : { tag, by: 'picked' };
}

/** The recogniser's catalogue names three languages by a code that ISO 639-1 does not have. */
const TO_ISO: Readonly<Record<string, string>> = { cmn: 'zh', yue: 'zh', fil: 'tl' };

export function isoOf(tag: string): string {
  const primary = tag.toLowerCase().split('-')[0] ?? '';
  return TO_ISO[primary] ?? primary;
}

/** The recogniser's tag for a language, in the person's own dialect when the browser names one (`en` with `en-GB` in the list). `undefined`: the recogniser does not know it. */
export function tagOf(iso: string, browserLanguages: readonly string[]): string | undefined {
  const plain = toSpeechTag(iso === 'tl' ? 'fil' : iso);
  if (plain === undefined) return undefined;
  const own = browserLanguages.map((language) => toSpeechTag(language)).find((tag) => tag !== undefined && isoOf(tag) === isoOf(plain));
  return own ?? plain;
}
