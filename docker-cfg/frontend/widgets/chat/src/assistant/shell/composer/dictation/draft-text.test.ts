import { describe, expect, it } from 'vitest';

import { toSpeechTag } from '@djangocfg/ui-core/lib/speech-language';

import { insertAt, thrownAway } from './draft-text';
import { isoOf, keptOf, storedOf, tagOf } from './language-tags';

describe('a dictated text in the draft', () => {
  it('goes to the caret, with the spaces it needs', () => {
    expect(insertAt('', 0, 0, 'hello')).toEqual({ text: 'hello', caret: 5 });
    expect(insertAt('Dear all,', 9, 9, 'hello')).toEqual({ text: 'Dear all, hello', caret: 15 });
    expect(insertAt('one three', 4, 4, 'two')).toEqual({ text: 'one two three', caret: 7 });
    expect(insertAt('one two.', 4, 7, 'three')).toEqual({ text: 'one three.', caret: 9 });
  });

  it('is thrown away when hardly a word is left, not when one is corrected', () => {
    expect(thrownAway('please send the invoice again', '')).toBe(true);
    expect(thrownAway('please send the invoice again', 'pl')).toBe(true);
    expect(thrownAway('please send the invoice again', 'please send the bill again')).toBe(false);
    expect(thrownAway('请问这个商品的运费是多少', '请问这个商品')).toBe(false);
  });
});

describe('language tags', () => {
  it('a found language is kept with its confirmations, and reads as the same language elsewhere', () => {
    expect(storedOf({ tag: 'ru-RU', by: 'found', count: 2 })).toBe('ru-RU-x-found-2');
    expect(keptOf('en-GB-x-found-2')).toEqual({ tag: 'en-GB', by: 'found', count: 2 });
    expect(toSpeechTag('ru-RU-x-found-2')).toBe('ru-RU');
    expect(keptOf('en-GB')).toEqual({ tag: 'en-GB', by: 'picked' });
    expect(keptOf('')).toBeUndefined();
  });

  it('takes the dialect of the browser, and knows what the recogniser does not', () => {
    expect(tagOf('en', ['ko-KR', 'en-GB'])).toBe('en-GB');
    expect(tagOf('ru', ['en-US'])).toBe('ru-RU');
    expect(tagOf('zh', ['zh-TW'])).toBe('cmn-Hant-TW');
    expect(tagOf('tl', [])).toBe('fil-PH');
    expect(tagOf('he', [])).toBeUndefined();
  });

  it('speaks ISO 639-1 to the server', () => {
    expect([isoOf('cmn-Hans-CN'), isoOf('fil-PH'), isoOf('ru-RU')]).toEqual(['zh', 'tl', 'ru']);
  });
});
