/** `:name:`, `:+1:`, `:100:`; not the middle of `10:30:45`. */
const EMOJI_NAME = /:(?:[+-]1|100|1234|(?=[\w+-]*[a-z])[\w+-]+):/i;

export const hasEmojiName = (text: string): boolean => EMOJI_NAME.test(text);
