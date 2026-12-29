import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';

import { CFG_KEYS } from '@djangocfg/api/storage';
import { useBrowserLanguages, useLocalStorage } from '@djangocfg/ui-core/hooks';
import { browserSpeechTags, useSpeechLanguage } from '@djangocfg/ui-core/lib/speech-language';

import { CONFIRMATIONS, confirmLanguage, leadingLanguage, serverDictationOf, type ChatAdapter, type VoiceCapability } from '../../../../chat/core';
import type { ComposerVoiceProps } from '../../../../chat/composer';
import { Dictation, type DictationView } from './dictation';
import { isoOf, keptOf, storedOf, tagOf } from './language-tags';
import { createWholeTranscriptSpeech } from './whole-transcript';

/** The dictation language the composer offers a picker for: a BCP-47 tag the host remembers. */
export interface SpeechLanguage {
  value: string;
  onChange: (language: string) => void;
}

/** What the composer's language menu gets. No `auto` and no `written` where the server does not dictate, or the host owns the language or the engine. */
export type SpeechMenu = NonNullable<ComposerVoiceProps['language']>;

const no = () => false;
const none = () => null;
const never = () => () => undefined;
const IDLE: DictationView = { kind: 'idle' };
const idle = () => IDLE;

/** What the dictation shows now; idle where there is none. */
export function useDictationView(dictation: Dictation | undefined): DictationView {
  return useSyncExternalStore(dictation?.subscribe ?? never, dictation?.view ?? idle, idle);
}

/**
 * The assistant's dictation for one adapter. Without the server's half it is the browser's recogniser in the picked or guessed language, as it always was.
 * With it (`status/` says `dictation: true`), a person whose language is not known is heard by the server until the same language is confirmed three times.
 * The count is kept where a picked language is, marked as found. An engine of the host's own (`hostVoice`) gets the same row, and nothing of the server.
 */
export function useDictation(adapter: ChatAdapter, given: SpeechLanguage | undefined, uiLocale: string, hostVoice?: VoiceCapability): { dictation: Dictation; voice: VoiceCapability | undefined; speech: SpeechMenu } {
  const theirs = useRef(hostVoice);
  theirs.current = hostVoice;
  const hasTheirs = hostVoice !== undefined;
  const server = hasTheirs ? undefined : serverDictationOf(adapter);
  const dictation = useMemo(
    // Through the ref: a host rebuilds its object on any render.
    () => new Dictation(hasTheirs ? () => ({ start: (onText, signal) => theirs.current!.start(onText, signal), stop: () => theirs.current?.stop() }) : createWholeTranscriptSpeech, server),
    [hasTheirs, server],
  );
  const browser = useBrowserLanguages();
  const { language: guessed } = useSpeechLanguage({ uiLocale });
  const [stored, store, forget] = useLocalStorage<string>(CFG_KEYS.chatSpeechLanguage.key, '');

  const offered = useSyncExternalStore(dictation.onOffered, dictation.offered, no);
  const typed = useSyncExternalStore(dictation.subscribe, dictation.typed, dictation.typed);
  const recording = useSyncExternalStore(dictation.subscribe, dictation.isRecording, no);
  const written = useSyncExternalStore(dictation.subscribe, dictation.written, none);

  const kept = given ? ({ tag: given.value, by: 'picked' } as const) : keptOf(stored);
  // Lent at every render, read at every start: the capability must not be rebuilt when the language changes.
  dictation.settings = {
    facts: () => ({ kept, guessed }),
    isoOf,
    tagOf: (iso) => tagOf(iso, browser.languages),
    onPick: store,
    onHeard: (iso, seconds) => {
      const tag = tagOf(iso, browser.languages);
      // A language that the recogniser does not have: the server stays, and an earlier count is over all the same.
      if (tag) store(storedOf(confirmLanguage(kept, tag, seconds)));
      else forget();
    },
    onForget: forget,
    owned: given !== undefined,
  };

  // A recording in progress keeps its button, whatever the server says meanwhile.
  const there = dictation.hasBrowser || offered || recording;
  const touch = offered || recording || hostVoice?.touch === true;
  const voice = useMemo<VoiceCapability | undefined>(() => (there ? { ...dictation.capability, touch } : undefined), [dictation, there, touch]);

  const leading = leadingLanguage(kept, typed);
  const known = leading?.known ? leading.tag : undefined;
  // Typed text was the last confirmation: written down, or the next chat, where nothing is typed yet, would count again.
  const settled = kept?.by === 'found' && kept.count < CONFIRMATIONS && known !== undefined ? storedOf({ ...kept, count: CONFIRMATIONS }) : undefined;
  useEffect(() => { if (settled) store(settled); }, [settled, store]);
  const picked = kept?.by === 'picked';
  const onAuto = useCallback(() => { if (picked) forget(); }, [picked, forget]);
  const value = kept?.tag ?? guessed;
  const keptTag = kept?.tag;
  const likely = useMemo(() => browserSpeechTags([...(keptTag ? [keptTag] : []), ...browser.languages, uiLocale]), [keptTag, browser.languages, uiLocale]);
  const speech = useMemo<SpeechMenu>(
    () => given ?? {
      value,
      onChange: (tag) => dictation.pick(tag),
      ...(offered ? { auto: { on: !picked, ...(known && !picked ? { known } : {}), onSelect: onAuto } } : {}),
      ...(written ? { written: { ...written, likely, onAgain: () => dictation.findAgain() } } : {}),
    },
    [given, value, dictation, offered, picked, known, onAuto, written, likely],
  );
  return { dictation, voice, speech };
}
