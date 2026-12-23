'use client';

import { useEffect, useMemo, useState } from 'react';
import { notFound } from 'next/navigation';

import { useAuth } from '@djangocfg/api/auth';
import { requestHumanRenderer } from '@djangocfg/widget-chat';
import {
  AssistantChat,
  createChatTransport,
  createVisitorChatTransport,
  createVisitorStore,
  signInOnRefusal,
  submitLead,
  useRememberedSession,
  useSession,
  useVisitorClaim,
  type ChatThreadCalls,
  type VisitorStore,
} from '@djangocfg/widget-chat/assistant';
import { PublicLayout } from '@layouts/PublicLayout';

import { ASSISTANT_ON, chatCalls, CHAT_MOUNT, API_ORIGIN } from './_lib/chat';

/**
 * The site assistant against django-cfg's ready chat (`ChatConfig`, audience "public", handoff on).
 * A visitor chats under small caps; at the cap the sign-in dialog opens, and after sign-in the conversation moves to
 * the account (claim). The model may offer a contact form for a person (`request_human`); it goes to the admin.
 * Shown only with NEXT_PUBLIC_DEMO_ASSISTANT=true (the server needs DEMO__ASSISTANT=true and a model key).
 */
export default function AssistantPage() {
  if (!ASSISTANT_ON) notFound();
  const { isAuthenticated, freshToken } = useAuth();
  const store = useMemo(() => createVisitorStore(), []);
  const [claimed, setClaimed] = useState<string | null>(null);

  useVisitorClaim({
    signedIn: isAuthenticated,
    baseUrl: API_ORIGIN,
    mount: CHAT_MOUNT,
    store,
    getToken: freshToken,
    onClaimed: setClaimed,
  });

  return (
    <PublicLayout>
      <section className="mx-auto flex h-[calc(100dvh-8rem)] max-w-3xl flex-col gap-4 px-4 py-8 sm:px-6">
        <header className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight">Assistant</h1>
          <p className="text-sm text-muted-foreground">
            {isAuthenticated ? 'Signed in: your chats are kept in your account.' : 'Try it without an account; a few messages, then sign in to go on.'}
          </p>
        </header>
        <div className="min-h-0 flex-1 rounded-2xl border border-border bg-card">
          {isAuthenticated ? (
            <SignedInChat key="user" freshToken={freshToken} open={claimed} />
          ) : (
            <VisitorChat key="visitor" store={store} />
          )}
        </div>
      </section>
    </PublicLayout>
  );
}

function VisitorChat({ store }: { store: VisitorStore }) {
  const { transport, api } = useMemo(() => createVisitorChatTransport({ baseUrl: API_ORIGIN, mount: CHAT_MOUNT, store }), [store]);
  return <Room transport={transport} api={api} lead={(threadId, form) => submitLead({ baseUrl: API_ORIGIN, mount: CHAT_MOUNT, threadId, form, store })} />;
}

function SignedInChat({ freshToken, open }: { freshToken: () => Promise<string | null>; open: string | null }) {
  const client: ChatThreadCalls = useMemo(() => chatCalls(freshToken), [freshToken]);
  const { transport, api } = useMemo(() => createChatTransport({ client, baseUrl: API_ORIGIN, mount: CHAT_MOUNT }), [client]);
  return (
    <Room
      transport={transport}
      api={api}
      storage={useRememberedSession('djangocfg-demo:assistant')}
      open={open}
      lead={(threadId, form) => submitLead({ baseUrl: API_ORIGIN, mount: CHAT_MOUNT, threadId, form, getToken: freshToken })}
    />
  );
}

type Lead = Parameters<typeof submitLead>[0]['form'];

function Room({
  transport,
  api,
  storage,
  open,
  lead,
}: {
  transport: Parameters<typeof useSession>[0]['transport'];
  api: Parameters<typeof useSession>[0]['api'];
  storage?: Parameters<typeof useSession>[0]['storage'];
  open?: string | null;
  lead: (threadId: string, form: Lead) => Promise<unknown>;
}) {
  const [threadId, setThreadId] = useState<string | null>(null);
  const dataRenderers = useMemo(
    () => ({
      request_human: requestHumanRenderer((form) => (threadId ? lead(threadId, form) : Promise.reject(new Error('no thread')))),
    }),
    [threadId, lead],
  );
  const session = useSession({
    transport,
    api,
    storage,
    // The default `assistant` kind declares no context keys and refuses any (400 invalid); a kind that wants the page lists it.
    getContext: () => undefined,
    dataRenderers,
    onRejected: signInOnRefusal(),
  });
  const current = session.thread.kind === 'ready' ? session.thread.session : null;
  useEffect(() => setThreadId(current), [current]);
  useEffect(() => {
    if (open && session.thread.kind === 'ready' && session.thread.session !== open) void session.switchTo(open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, session.thread.kind]);

  if (session.thread.kind !== 'ready') return null;
  return (
    <AssistantChat
      adapter={session.adapter}
      conversation={{ id: session.thread.id, history: session.thread.history }}
      draftRoom={session.thread.session ?? 'new'}
      notice={session.notice}
      onRetry={session.reload}
      dataRenderers={dataRenderers}
      suggestions={['What is Django CFG?', 'I would like to talk to someone from the team']}
    />
  );
}
