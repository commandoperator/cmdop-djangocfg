'use client';

import * as assistant from '@djangocfg/widget-chat/assistant';

/** Everything behind the button, in a chunk of its own. */
export default function Conversation() {
  return <p>{Object.keys(assistant).length}</p>;
}
