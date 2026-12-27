import { useEffect, useSyncExternalStore } from 'react';
import type { Options } from 'react-markdown';

type Pluggable = NonNullable<Options['remarkPlugins']>[number];

/**
 * `:smile:` -> 😄, loaded only for a text that has such a name: the table of names weighs more than the whole markdown
 * parser, and nearly every text writes the emoji itself. Until it is there, and on the server, the name shows as written.
 */
let plugin: Pluggable | undefined;
let asked = false;
const waiting = new Set<() => void>();

/** `:name:`, `:+1:`, `:100:`; not the middle of `10:30:45`. */
const EMOJI_NAME = /:(?:[+-]1|100|1234|(?=[\w+-]*[a-z])[\w+-]+):/i;

export const hasEmojiName = (text: string): boolean => EMOJI_NAME.test(text);

function load(): void {
  if (asked) return;
  asked = true;
  import('remark-emoji').then(
    (m) => {
      plugin = m.default as Pluggable;
      waiting.forEach((tell) => tell());
    },
    () => {
      asked = false; // the next text tries again
    },
  );
}

const subscribe = (tell: () => void) => {
  waiting.add(tell);
  return () => {
    waiting.delete(tell);
  };
};

/** The plugin when `text` needs it and it has loaded. */
export function useEmojiPlugin(text: string): Pluggable | undefined {
  const needed = hasEmojiName(text);
  const loaded = useSyncExternalStore(subscribe, () => plugin, () => undefined);
  useEffect(() => {
    if (needed) load();
  }, [needed]);
  return needed ? loaded : undefined;
}
