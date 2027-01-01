'use client';
import type { SitePage } from '../../../chat/core/links';
import { PAGE_KEY, createPageShare, type ClientContext, type PageOption } from './page';
import { useAskTarget } from '../../../chat/store/composing/ask-target';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { tellAnalytics } from '../../../chat/utils/site-analytics';
import { attachPageShare, BLOCK_KINDS, OBJECT_KINDS, type ChatAdapter, type ChatMessage } from '../../../chat/core';

import { useAssistantCopy, type SessionNotice } from '../../../i18n/assistant';
import { sessionCopyFor } from './session-copy';

import type { ChatContext, Phase } from '../../wire/frames';
import type { StoredConversation, StoredThread } from '../../wire/stored';
import { type ChatHttpError, type ChatTransport } from '../../wire/transport';
import { createStreamAdapter, type AdapterDeps } from './adapter';
import { sendFeedbackTurn } from './feedback';
import { fromStoredThread } from './from-stored';
import { readOnOpening, whenClosed } from './opening';
import { reconcile } from './reconcile';
import { NO_SESSION, type SessionStorage, type ThreadApi } from '../threads/sessions';

/** The kinds a live payload may have: the host's explicit list, else the keys of its renderers plus the package's own blocks, else no filter (`undefined`). */
export function payloadKindsOf({ payloadKinds, dataRenderers }: Pick<SessionDeps, 'payloadKinds' | 'dataRenderers'>): readonly string[] | undefined {
  if (payloadKinds) return payloadKinds;
  return dataRenderers ? [...Object.keys(dataRenderers), ...BLOCK_KINDS, ...OBJECT_KINDS] : undefined;
}

export interface SessionCopy {
  messages: AdapterDeps['messages'];
  /** Live label per phase ("Searching the catalog..."). */
  status: Record<Phase, string>;
  /** Shown on a message that ended in an error when the thread is reloaded. */
  failedText: string;
}

export interface SessionDeps {
  transport: ChatTransport;
  /** Absent: an anonymous session. Nothing is fetched or listed, the room starts empty, "new chat" empties it, and a lost stream cannot be reconciled (the notice offers Retry). */
  api?: ThreadApi;
  /** Remembers the last used session so a reload returns to it. Absent: the newest session is shown. */
  storage?: SessionStorage;
  getContext: () => ChatContext | undefined;
  /**
   * The page the user has open goes with every turn as `context._page` (address without query and hash, ids as `:id`,
   * title, main heading, language, the `data-ai-subject` a page declares). Default `true`. `false` never sends it; a
   * function shapes or drops it (`null`) first. The server tells the model; no kind needs a schema for it.
   */
  sendPage?: PageOption;
  /**
   * The pages of this site the assistant may link to: `['/pricing', { path: '/catalog/*', title: 'Catalog' }, '/help/**']`, without the
   * locale prefix. The model is told the list (django-cfg 2.4.247+), and a link to any other path of this app is drawn as plain text, so
   * nobody clicks into a 404. Absent: every path is a link. Keep the list at module level.
   */
  sitePages?: readonly SitePage[];
  /**
   * The hidden client context sent as `context._client` with every turn: what the user did not type but every answer
   * depends on (currency, destination, language, project keys). Read at send time. The browser's `timezone` and
   * `locale` are added under the host's values. Absent: nothing is sent. The kind declares `client_schema` on the
   * server (django-cfg 2.4.195+), which drops undeclared keys.
   */
  clientContext?: () => ClientContext | undefined;
  /** The `kind`s the host draws; any other live payload is dropped and reported. Absent: the keys of `dataRenderers` plus the kinds the package draws itself (`ask`, `approval`, `changes`); with neither, every kind is forwarded. */
  payloadKinds?: readonly string[];
  /** The same map the host gives `AssistantChat`; only its keys are read, so a host lists its kinds once. `payloadKinds`, when given, wins. */
  dataRenderers?: Readonly<Record<string, unknown>>;
  onUnknownPayload?: (kind: string) => void;
  /** Absent: the bundled words for the active language. */
  copy?: SessionCopy;
  onRejected?: (error: ChatHttpError) => void;
  onNetworkFailure?: () => void;
  /** The waits before a conversation that did not load is read again, in ms. Default: 1 s, then 3 s. */
  loadRetryDelaysMs?: readonly number[];
}

/** `id` is the transcript's identity (the session plus a revision: a new one reseeds the widget); `session` is the session itself, `null` before the first send.
 * `error` is not given any more (0.1.108): a conversation that does not load leaves an empty chat and the notice `notLoaded`. */
export type ThreadState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; id: string; session: string | null; history: ChatMessage[] };

/**
 * `reconnecting`: the stream was lost and the server is being asked; `stalled`: the answer is still running after the budget (offer Retry);
 * `unavailable`, `closed`, `notLoaded`: see `SessionNotice`.
 */
export type { SessionNotice };

export interface Session {
  thread: ThreadState;
  /** The conversation on the server, known from the first send on (for `submitLead`, `sendRequest`). `thread.session` is the one the transcript was loaded from. */
  conversationId: string | null;
  adapter: ChatAdapter;
  /** Live progress label while a run streams; null otherwise. */
  statusLabel: string | null;
  notice: SessionNotice | null;
  /** Load the session again (after a load error or a stalled run). */
  reload: () => void;
  /** The viewer's sessions, newest activity first; `null` until `refreshSessions` has answered once. */
  sessions: StoredThread[] | null;
  refreshSessions: () => void;
  /** A turn is in flight: starting or switching a session is refused until it ends (Stop ends it). */
  busy: boolean;
  /** "New chat": a new empty session, shown at once. A no-op while the current one is empty. Resolves `false` while a turn runs or when creation failed. */
  startNew: () => Promise<boolean>;
  /** Show another session. Resolves `false` while a turn runs or when loading failed (the current one stays). */
  switchTo: (id: string) => Promise<boolean>;
  /**
   * Tell the server what became of a card (`messageId` is the answer that carried it) as a hidden turn: empty text, `context.feedback = {message_id, payload}`,
   * no user bubble. The answer, if any, is shown by reloading the session from the server when the run ends. Rejects with the `ChatHttpError` of a refusal
   * (`code: 'already_given'` is the kind saying it already has this feedback) and with `ChatNetworkError`; resolves when the run ended.
   */
  sendFeedback: (messageId: string, payload: unknown) => Promise<void>;
}

/**
 * The signed-in assistant's sessions: the shown session from the server (no client copy), the adapter for new messages, the live status label, and the reconcile
 * that runs when a stream is lost. A new `history` identity (`id` carries a revision) reseeds the widget only between runs.
 */
export function useSession(given: SessionDeps): Session {
  const askTarget = useAskTarget();
  const bundled = useAssistantCopy();
  const deps = { ...given, copy: given.copy ?? sessionCopyFor(bundled) };
  const ref = useRef(deps);
  ref.current = deps;
  const [thread, setThread] = useState<ThreadState>({ kind: 'loading' });
  const [phase, setPhase] = useState<Phase | null>(null);
  const [notice, setNotice] = useState<SessionNotice | null>(null);
  const [sessions, setSessions] = useState<StoredThread[] | null>(null);
  const [busy, setBusy] = useState(false);
  // Seed history does not contain live turns; callbacks also precede React's busy render.
  const activity = useRef({ busy: false, empty: true, turn: 0 });
  const onActive = useCallback((active: boolean) => {
    activity.current.busy = active;
    if (active) {
      setNotice((shown) => (shown === 'unavailable' || shown === 'closed' || shown === 'notLoaded' ? null : shown)); // asked all the same: perhaps it can now
      if (activity.current.empty) tellAnalytics('assistant_started');
      activity.current.empty = false;
      activity.current.turn += 1;
    }
    setBusy(active);
  }, []);
  const revision = useRef(0);
  const live = useRef<AbortController | null>(null);
  const lifetime = useRef<AbortController | null>(null);
  const getLifetimeSignal = useCallback(() => lifetime.current?.signal ?? AbortSignal.abort(), []);
  /** The shown session's id; `null` before the first send. Written with the storage, in one place. The state is the same id for the host. */
  const current = useRef<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const remember = useCallback((id: string | null, signal: AbortSignal) => {
    if (signal.aborted) return;
    current.current = id;
    setConversationId(id);
    ref.current.storage?.write(id);
  }, []);

  const seed = useCallback(
    (conversation: StoredConversation, signal: AbortSignal) => {
      if (signal.aborted) return;
      revision.current += 1;
      remember(conversation.id, signal);
      // An answer the server is still writing (a reload in the middle of it): the store goes on with it through the adapter's `followMessage`.
      const running = conversation.messages.at(-1)?.status === 'running';
      const follow = running && Boolean(ref.current.transport.attach);
      const history = fromStoredThread(conversation.messages, ref.current.copy.failedText, follow);
      activity.current.empty = history.length === 0;
      setThread({ kind: 'ready', id: `${conversation.id ?? 'new'}:${revision.current}`, session: conversation.id, history });
      // A transport that cannot follow: read the thread until the answer is there.
      if (running && !follow) settle.current();
    },
    [remember],
  );
  const settle = useRef<() => void>(() => undefined);
  settle.current = () => {
    const owner = getLifetimeSignal();
    if (owner.aborted) return;
    const api = ref.current.api;
    if (!api) return setNotice('stalled');
    setNotice('reconnecting');
    live.current?.abort();
    const controller = new AbortController();
    live.current = controller;
    const signal = AbortSignal.any([owner, controller.signal]);
    reconcile({ fetchConversation: (readSignal) => api.load(current.current ?? '', readSignal), signal }).then(
      (result) => {
        if (signal.aborted) return;
        if (result.outcome === 'timeout') return setNotice('stalled');
        setNotice(null);
        seed(result.conversation, signal);
      },
      () => !signal.aborted && setNotice('stalled'),
    );
  };

  const load = useCallback(() => {
    const owner = getLifetimeSignal();
    if (owner.aborted) return;
    live.current?.abort();
    const controller = new AbortController();
    live.current = controller;
    const signal = AbortSignal.any([owner, controller.signal]);
    setThread({ kind: 'loading' });
    setNotice(null);
    const { api, storage } = ref.current;
    if (!api) return seed(NO_SESSION, signal);
    const turn = activity.current.turn;
    readOnOpening({ api, storage, signal, shown: current.current, forget: () => remember(null, signal), delays: ref.current.loadRetryDelaysMs }).then(
      (conversation) => seed(conversation, signal),
      () => {
        if (signal.aborted) return;
        // No dead end: an empty chat that works, and a line with Retry. The storage keeps the id, so the conversation is there at the next visit.
        current.current = null; setConversationId(null);
        activity.current.empty = true;
        setThread({ kind: 'ready', id: `new:${++revision.current}`, session: null, history: [] });
        setNotice((shown) => (shown === 'closed' ? shown : 'notLoaded')); // both: the way to a person matters more
      },
    );
    whenClosed(api, signal, () => activity.current.turn === turn && setNotice((shown) => (shown === null || shown === 'notLoaded' ? 'closed' : shown))); // asked meanwhile: the answer itself says it
  }, [seed, remember, getLifetimeSignal]);

  useEffect(() => {
    // Each effect setup owns a different signal: replay cannot revive earlier callbacks.
    const owner = new AbortController();
    lifetime.current = owner;
    activity.current.busy = false;
    setBusy(false);
    setPhase(null);
    load();
    return () => {
      owner.abort();
      live.current?.abort();
      live.current = null;
      if (lifetime.current === owner) lifetime.current = null;
    };
  }, [load]);

  const threadFor = useCallback(async (signal: AbortSignal) => {
    signal.throwIfAborted();
    if (current.current) return current.current;
    const api = ref.current.api;
    if (!api) throw new Error('Thread API is unavailable');
    const created = await api.create();
    signal.throwIfAborted();
    remember(created.id, signal);
    return created.id;
  }, [remember]);

  // Derived from the renderers, so a new array per render: keyed by content, or the adapter would be rebuilt on every render.
  const wanted = payloadKindsOf(deps);
  const kindsKey = wanted?.join('\n');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const kinds = useMemo(() => wanted, [kindsKey]);
  // An older server refused `_page`: the plaque hides with it. Reset with each adapter, whose own refusals start empty.
  const pageRefused = useRef({ value: false, listeners: new Set<() => void>() });
  const adapter = useMemo(
    () => {
      pageRefused.current.value = false;
      const created = createStreamAdapter({
        askTarget,
        transport: deps.transport,
        // First send creates a session without reseeding away its live message.
        threadFor: ref.current.api ? threadFor : undefined,
        getLifetimeSignal,
        getContext: () => ref.current.getContext(),
        pageOption: () => ref.current.sendPage,
        sitePages: () => ref.current.sitePages,
        clientContext: () => ref.current.clientContext,
        onRefused: (key) => {
          if (key !== PAGE_KEY) return;
          pageRefused.current.value = true;
          pageRefused.current.listeners.forEach((listener) => listener());
        },
        onStatus: setPhase,
        payloadKinds: kinds,
        onUnknownPayload: (kind) => ref.current.onUnknownPayload?.(kind),
        onActive,
        onUnavailable: () => setNotice('unavailable'),
        onRejected: (error) => {
          // The session vanished (purged, or another account's): forget it, the next send starts a fresh one.
          if (error.code === 'not_found') remember(null, getLifetimeSignal());
          ref.current.onRejected?.(error);
        },
        onNetworkFailure: () => ref.current.onNetworkFailure?.(),
        messages: {
          rejected: (error) => ref.current.copy.messages.rejected(error),
          streamError: (code, message, retryable) => ref.current.copy.messages.streamError(code, message, retryable),
          get failed() {
            return ref.current.copy.messages.failed;
          },
        },
        onInterrupted: () => settle.current(),
      });
      // The plaque above the composer reads the same inputs the adapter sends with (`AssistantChat` finds it through the adapter).
      return attachPageShare(
        created,
        createPageShare({
          askTarget,
          option: () => ref.current.sendPage,
          sitePages: () => ref.current.sitePages,
          context: () => ref.current.getContext(),
          refused: () => pageRefused.current.value,
          subscribe: (listener) => {
            pageRefused.current.listeners.add(listener);
            return () => pageRefused.current.listeners.delete(listener);
          },
        }),
      );
    },
    // The transport is one per mounted chat; everything else is read through `ref`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [askTarget, deps.transport, kinds, Boolean(deps.api), seed, remember, onActive, threadFor, getLifetimeSignal],
  );

  const refreshSessions = useCallback(() => {
    const signal = getLifetimeSignal();
    if (signal.aborted) return;
    ref.current.api?.list(signal).then(
      (rows) => { if (!signal.aborted) setSessions(rows); },
      () => undefined,
    );
  }, [getLifetimeSignal]);

  const show = useCallback(
    async (read: (signal: AbortSignal) => Promise<StoredConversation>): Promise<boolean> => {
      const owner = getLifetimeSignal();
      if (owner.aborted) return false;
      const turn = activity.current.turn;
      live.current?.abort();
      const controller = new AbortController();
      live.current = controller;
      const signal = AbortSignal.any([owner, controller.signal]);
      try {
        const conversation = await read(signal);
        if (signal.aborted || activity.current.turn !== turn) return false;
        setNotice(null);
        seed(conversation, signal);
        return true;
      } catch {
        return false;
      }
    },
    [seed, getLifetimeSignal],
  );

  const startNew = useCallback(async () => {
    if (getLifetimeSignal().aborted || activity.current.busy) return false;
    if (activity.current.empty) return true;
    const api = ref.current.api;
    if (!api) return show(async () => NO_SESSION);
    return show(async () => {
      const created = await api.create();
      return { id: created.id, messages: [] };
    });
  }, [show, getLifetimeSignal]);

  const switchTo = useCallback(
    async (id: string) => {
      if (getLifetimeSignal().aborted) return false;
      const api = ref.current.api;
      if (id === current.current || !api) return true;
      if (activity.current.busy) return false;
      return show((signal) => api.load(id, signal));
    },
    [show, getLifetimeSignal],
  );

  const sendFeedback = useCallback(
    async (messageId: string, payload: unknown) => {
      const owner = getLifetimeSignal();
      owner.throwIfAborted();
      const controller = new AbortController();
      live.current?.abort();
      live.current = controller;
      const signal = AbortSignal.any([owner, controller.signal]);
      await sendFeedbackTurn(
        {
          transport: ref.current.transport,
          threadFor: ref.current.api ? threadFor : undefined,
          getLifetimeSignal,
          getContext: () => ref.current.getContext(),
          onStatus: setPhase,
          onActive,
          onRejected: (error) => {
            if (error.code === 'not_found') remember(null, getLifetimeSignal());
            ref.current.onRejected?.(error);
          },
          onNetworkFailure: () => ref.current.onNetworkFailure?.(),
        },
        messageId,
        payload,
        signal,
      );
      const api = ref.current.api;
      if (!api || signal.aborted || !current.current) return;
      const conversation = await api.load(current.current, signal).catch(() => null);
      if (conversation) seed(conversation, signal);
    },
    [seed, remember, onActive, threadFor, getLifetimeSignal],
  );

  return { thread, conversationId, adapter, statusLabel: phase ? ref.current.copy.status[phase] : null, notice, reload: load, sessions, refreshSessions, busy, startNew, switchTo, sendFeedback };
}
