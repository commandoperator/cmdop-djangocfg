/** Puts `text` where the caret is (over the selection), with a space on a side that needs one. `caret`: where it stands afterwards. */
export function insertAt(draft: string, start: number, end: number, text: string): { text: string; caret: number } {
  const before = draft.slice(0, start);
  const after = draft.slice(end);
  const lead = before === '' || /\s$/.test(before) ? '' : ' ';
  const tail = after === '' || /^[\s.,!?;:)]/.test(after) ? '' : ' ';
  const upTo = `${before}${lead}${text}`;
  return { text: `${upTo}${tail}${after}`, caret: upTo.length };
}

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];

/** Whether the dictated text is gone from the draft: under a fifth of its words is left. A corrected word is not "thrown away". */
export function thrownAway(dictated: string, draft: string): boolean {
  const said = wordsOf(dictated);
  if (said.length === 0) return false;
  // Languages without spaces make one long "word" of a sentence, so a long one counts by its beginning.
  const held = draft.toLowerCase();
  const left = said.filter((word) => held.includes(word.length > 6 ? word.slice(0, 4) : word)).length;
  return left / said.length < 0.2;
}
