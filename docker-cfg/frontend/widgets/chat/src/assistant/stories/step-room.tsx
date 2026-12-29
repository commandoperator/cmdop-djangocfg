import { useEffect, useState } from 'react';
import { I18nProvider } from '@djangocfg/i18n';

import type { PartRegistry } from '../../chat/primitives';
import { createChatStore } from '../../chat/store';
import { createStreamAdapter, fromStoredThread, scriptedTransport, type ScriptStep } from '../session';
import { AssistantChat, type StepsOption } from '../shell';
import type { StoredMessage } from '../wire';
import { stored } from './step-script';

const FAILED = 'Something went wrong. Try again.';

export interface StepRoomProps {
  /** A turn that plays. */
  readonly script?: readonly ScriptStep[];
  /** An answer read back from the server. */
  readonly answer?: StoredMessage;
  readonly question?: string;
  readonly width?: number;
  readonly height?: number;
  readonly dir?: 'ltr' | 'rtl';
  readonly locale?: string;
  readonly steps?: StepsOption;
  readonly renderers?: PartRegistry;
  readonly composer?: boolean;
}

/** A chat of one question through the production adapter, store and renderers. */
export function StepRoom({ script, answer, question = 'How long does the delivery take?', width = 400, height = 290, dir = 'ltr', locale = 'en', steps, renderers, composer = false }: StepRoomProps) {
  const [{ adapter, store }] = useState(() => {
    const made = createStreamAdapter({ transport: scriptedTransport([...(script ?? [])]), getContext: () => undefined, onStatus: () => undefined, messages: { rejected: () => FAILED, streamError: () => FAILED, failed: FAILED } });
    return { adapter: made, store: createChatStore({ adapter: made, makeId: () => globalThis.crypto.randomUUID(), now: () => Date.now() }) };
  });
  useEffect(() => {
    if (answer !== undefined) store.load(fromStoredThread([stored({ id: 'u1', seq: 1, role: 'user', text: question }), answer], FAILED));
    if (script !== undefined) void store.send({ text: question });
    return () => store.stop();
  }, [store, script, answer, question]);
  return (
    <I18nProvider locale={locale}>
      <div dir={dir} style={{ width, height, maxWidth: '100%' }} className="flex flex-col overflow-hidden rounded-xl border border-border bg-background text-foreground">
        <AssistantChat adapter={adapter} store={store} {...(steps === undefined ? {} : { steps })} {...(renderers === undefined ? {} : { renderers })} {...(composer ? {} : { readOnly: <></> })} messageSounds={false} className="h-full min-h-0 ps-4" />
      </div>
    </I18nProvider>
  );
}

export interface StepState extends StepRoomProps {
  readonly caption: string;
}

/** Many states side by side, each a chat of its own. */
export function StepWall({ states, ...room }: { states: readonly StepState[] } & StepRoomProps) {
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-5">
      {states.map(({ caption, ...state }) => (
        <figure key={caption} className="m-0 flex flex-col gap-1.5" data-state={caption}>
          <figcaption className="text-xs text-muted-foreground">{caption}</figcaption>
          <StepRoom {...room} {...state} />
        </figure>
      ))}
    </div>
  );
}
