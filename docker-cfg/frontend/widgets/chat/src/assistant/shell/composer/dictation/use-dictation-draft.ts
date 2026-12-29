import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';

import { useBrowserLanguages } from '@djangocfg/ui-core/hooks';

import { languageOfScript } from '../../../../chat/core';
import type { useComposer } from '../../../../chat/composer';
import type { ComposerNodes } from '../focus/use-composer-nodes';
import { useSentPrompts } from '../use-sent-prompts';
import { insertAt } from './draft-text';
import type { Dictation } from './dictation';
import { tagOf } from './language-tags';

/** How many of the last messages say what the person writes in now. */
const RECENT = 5;
/** The browser's detector guesses from anything; below this it is not asked. */
const LEAST_LETTERS = 20;
const LEAST_CONFIDENCE = 0.9;

const never = () => () => undefined;
const no = () => false;

interface DetectorLike { detect: (text: string) => Promise<readonly { detectedLanguage?: string; confidence?: number }[]>; destroy?: () => void }
interface DetectorMaker { availability: () => Promise<string>; create: () => Promise<DetectorLike> }

/** The browser's own detector of a text's language, only where it is there and downloaded: `create` in any other state would fetch a model. */
export async function detectLanguage(text: string): Promise<string | undefined> {
  const maker = (globalThis as { LanguageDetector?: DetectorMaker }).LanguageDetector;
  if (!maker || (text.match(/\p{L}/gu)?.length ?? 0) < LEAST_LETTERS) return undefined;
  try {
    if ((await maker.availability()) !== 'available') return undefined;
    const detector = await maker.create();
    const [best] = await detector.detect(text);
    detector.destroy?.();
    return best?.detectedLanguage && best.detectedLanguage !== 'und' && (best.confidence ?? 0) >= LEAST_CONFIDENCE ? best.detectedLanguage : undefined;
  } catch {
    return undefined;
  }
}

/** Joins the dictation to the composer: it writes into the field, sees what becomes of its text, and learns the language of what the person types. */
export function useDictationDraft(dictation: Dictation | undefined, { field }: ComposerNodes, composer: RefObject<ReturnType<typeof useComposer>>): void {
  const { draft: { text }, onSend } = composer.current;
  const sent = useSentPrompts();
  const { languages } = useBrowserLanguages();
  const offered = useSyncExternalStore(dictation?.onOffered ?? never, dictation?.offered ?? no, no);

  useEffect(() => {
    if (!dictation) return;
    dictation.draft = {
      insert(said, instead) {
        const now = composer.current.draft.text;
        const node = field();
        const old = instead ? now.lastIndexOf(instead) : -1;
        // A field nobody has touched reports its caret at the start, and the words belong after what is there.
        const untouched = !node || (node.selectionStart === 0 && node.selectionEnd === 0 && document.activeElement !== node);
        const start = old >= 0 ? old : untouched ? now.length : node.selectionStart;
        const end = old >= 0 ? old + instead!.length : untouched ? now.length : node.selectionEnd;
        const next = insertAt(now, start, end, said);
        composer.current.setText(next.text);
        // The field holds the new text one render later; without this the caret jumps to its end.
        window.setTimeout(() => field()?.setSelectionRange(next.caret, next.caret), 0);
      },
    };
    return () => {
      dictation.draft = null;
      dictation.dispose();
    };
  }, [dictation, field, composer]);

  useEffect(() => dictation?.draftChanged(text), [dictation, text]);
  useEffect(() => (dictation ? onSend(() => dictation.sent()) : undefined), [dictation, onSend]);

  const [detected, setDetected] = useState<string | undefined>(undefined);
  const asked = useRef('');
  useEffect(() => {
    if (!dictation) return;
    const typed = [text, ...sent.slice(-RECENT).reverse()].filter((line) => line.trim() !== '' && !dictation.wasDictated(line));
    const script = typed.map(languageOfScript).find((language) => language !== undefined);
    const language = script ?? detected;
    dictation.setTyped(language === undefined ? undefined : tagOf(language, languages));
  }, [dictation, text, sent, detected, languages]);

  // Asked about sent messages only, not at every key, and only where the answer is of use.
  useEffect(() => {
    if (!dictation || !offered) return;
    const lines = sent.slice(-RECENT).filter((line) => !dictation.wasDictated(line)).join('\n').slice(-1000);
    if (lines === asked.current) return;
    asked.current = lines;
    void detectLanguage(lines).then((language) => { if (asked.current === lines) setDetected(language); });
  }, [dictation, sent, offered]);
}
