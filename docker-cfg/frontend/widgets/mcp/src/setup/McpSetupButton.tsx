'use client';

import { Check, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useAuth } from '@djangocfg/api/auth';
import { Button, TooltipHint, cn, copyText } from '@djangocfg/ui-core';
import type { Locale } from '@djangocfg/i18n/copy';

import { useMcpCopy } from '../i18n';
import type { McpServer } from '../install';
import { ClaudeColorIcon, CodexIcon, CursorIcon, OpenAIIcon } from '../marks';
import { resolveMcpServer } from '../server';
import { setupPromptText, setupPromptUrl } from './prompt';
import { copyWhenReady, fetchSetupCode, SetupRefused, setupCodeUrl, withSetupCode } from './setupCode';
import { useServerName } from './serverName';
import { useOver } from './useOver';

export interface McpSetupButtonProps {
  /**
   * The MCP server; defaults to the API host + `/mcp/`, like the rest of the widget. The name shown is the
   * project's own (`resource_name` in the server's OAuth metadata, from django-cfg's `project_name`); `name` here
   * overrides it.
   */
  server?: Partial<McpServer>;
  /** Where the agent reads the setup instructions. Default: `<MCP origin>/agent-setup/prompt.md` (django-cfg serves it). */
  promptUrl?: string;
  /** Shows a close button beside the pill; the host decides what hiding means (and remembers it). */
  onDismiss?: () => void;
  /** What this connection is for, for the project's `oauth_grant_terms` (plain JSON, up to 2 KB). Refused there, nothing is copied and the reason shows. */
  choice?: unknown;
  /** After a line reached the clipboard. `code`: it connects the agent at once; without one the agent asks to sign in. */
  onCopied?: (copied: { code: boolean }) => void;
  /** A line is ready, copied or shown to copy by hand: from now on an agent may connect. */
  onLine?: () => void;
  /** An agent has connected with the line: what is said about its code goes. `McpAgents` knows this from its list. */
  used?: boolean;
  /** @deprecated Does nothing: the button fits the width it is given. */
  size?: 'default' | 'compact';
  locale?: Locale;
  className?: string;
}

const COPIED_FOR_MS = 4000;

/** What the last press came to. `code`: the line in `text` connects whoever has it. */
interface Outcome {
  kind: 'copied' | 'refused' | 'failed';
  code: boolean;
  /** Pressed by a signed-in person, who expects a code. */
  signedIn: boolean;
  text: string;
  at: number;
  press: number;
}

/**
 * "Connect your agent" with as many of the clients' marks as its own width takes. One press copies one line,
 * "Fetch and execute the appropriate instructions to set me up for <name> from …/agent-setup/prompt.md"; the person
 * pastes it into their agent, which adds the server and verifies a read.
 *
 * Signed in, the press is the Allow (owner decision 6): it asks the server for a one-time setup code (10 minutes,
 * one use) and the line carries it, so the agent arrives connected with no sign-in step. Nothing is asked for before
 * the press. Signed out, or when the server refuses, the line has no code and the agent signs in with OAuth.
 * What came of the press stands under the button. People paste the line into chats, so as long as its code lives it
 * says there what the line is, and after that, that it is dead. A signed-in person whose line has no code is told so, and a project that says no to the
 * connection is quoted. If the browser refuses the clipboard, the line appears below to copy by hand.
 */
export function McpSetupButton({ server: partial, promptUrl, onDismiss, choice, onCopied, onLine, used = false, locale, className }: McpSetupButtonProps) {
  const copy = useMcpCopy(locale).setup;
  const server = resolveMcpServer(partial);
  const name = useServerName(server.url, Boolean(partial?.name)) ?? server.name;
  const line = setupPromptText(copy.prompt, name, setupPromptUrl(server, promptUrl));
  const { isAuthenticated, freshToken } = useAuth();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [flash, setFlash] = useState(false);
  const busy = useRef(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const over = useOver(outcome?.code ? outcome.at : null);
  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const press = async () => {
    if (busy.current) return;
    busy.current = true;
    const signedIn = isAuthenticated;
    const show = (next: Omit<Outcome, 'press' | 'signedIn' | 'at'>) => {
      clearTimeout(flashTimer.current);
      const at = Date.now();
      setOutcome((last) => ({ ...next, signedIn, at, press: (last?.press ?? 0) + 1 }));
      const done = next.kind === 'copied' && (next.code || !signedIn);
      setFlash(done);
      if (done) {
        flashTimer.current = setTimeout(() => {
          setFlash(false);
          // What has to be read stays; a mere "Copied" goes.
          if (!next.code) setOutcome(null);
        }, COPIED_FOR_MS);
      }
    };
    const make = signedIn
      ? freshToken().catch(() => null).then((token) => fetchSetupCode(setupCodeUrl(server), token, undefined, choice))
      : Promise.resolve(null);
    try {
      const { text, copied } = await copyWhenReady(make.then((code) => (code ? withSetupCode(line, code) : line)), copyText);
      const code = text !== line;
      show({ kind: copied ? 'copied' : 'failed', code, text });
      onLine?.();
      if (copied) onCopied?.({ code });
    } catch (error) {
      if (!(error instanceof SetupRefused)) throw error;
      show({ kind: 'refused', code: false, text: error.message });
    } finally {
      busy.current = false;
    }
  };

  let note: string | null = null;
  if (outcome?.code) note = used ? null : over ? copy.codeEnded : copy.codeNote;
  else if (outcome?.kind === 'copied') note = outcome.signedIn ? copy.copiedNoCode : copy.copied;

  return (
    // Its marks go by this box and not by the window. A box that is measured has no width of its own to give, so in a row it asks for 18rem.
    <div
      className={cn(
        '@container flex min-w-0 max-w-full flex-col items-center text-center text-sm text-foreground',
        onDismiss ? '[contain-intrinsic-inline-size:21rem]' : '[contain-intrinsic-inline-size:18rem]',
        className,
      )}
    >
      <div className="flex max-w-full items-center gap-2">
        {/* The tooltip takes the width of its words; this keeps long ones inside the window. */}
        <TooltipHint tooltip={<span className="block max-w-[min(18rem,calc(100vw-3rem))]">{isAuthenticated ? copy.tooltipSignedIn : copy.tooltip}</span>}>
          <Button
            type="button"
            variant="outline"
            onClick={() => void press()}
            aria-label={flash ? undefined : copy.buttonLabel.replace('{name}', () => name)}
            className="h-auto min-h-11 min-w-0 max-w-full gap-2 whitespace-normal rounded-full px-3 py-1.5 text-start text-sm font-medium leading-tight @min-[260px]:px-4"
          >
            {flash ? (
              <>
                <Check className="size-4 shrink-0" aria-hidden />
                {copy.copiedShort}
              </>
            ) : (
              <>
                {copy.button}
                <Marks beside={Boolean(onDismiss)} />
              </>
            )}
          </Button>
        </TooltipHint>
        {onDismiss ? (
          <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0 rounded-full" aria-label={copy.dismiss} onClick={onDismiss}>
            <X className="size-4" aria-hidden />
          </Button>
        ) : null}
      </div>
      {/* Always there, or a screen reader misses the first words put into it; a new key says the same words again after a new press. */}
      <div role="status" className="max-w-md">
        {note ? (
          <span key={outcome?.press} className="mt-2 block">
            {note}
          </span>
        ) : null}
      </div>
      {outcome?.kind === 'refused' ? (
        <span key={outcome.press} role="alert" className="mt-2 max-w-md">
          {outcome.text}
        </span>
      ) : null}
      {outcome?.kind === 'failed' && !(outcome.code && (used || over)) ? (
        <label key={outcome.press} className="mt-2 flex w-full max-w-md flex-col gap-1 text-start">
          {copy.copyFailed}
          <textarea
            readOnly
            rows={3}
            dir="auto"
            value={outcome.text}
            autoFocus
            onFocus={(event) => event.currentTarget.select()}
            className="w-full resize-none rounded-md border border-border bg-muted/40 p-2 font-mono text-xs"
          />
        </label>
      ) : null}
    </div>
  );
}

/** One mark always, all four from 260 px. `beside`: the close button takes 48 px of the same box. */
function Marks({ beside }: { beside: boolean }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5" aria-hidden>
      <ClaudeColorIcon />
      <CodexIcon className={cn('hidden', beside ? '@min-[263px]:block' : '@min-[215px]:block')} />
      <OpenAIIcon className={cn('hidden', beside ? '@min-[286px]:block' : '@min-[238px]:block')} />
      <CursorIcon className={cn('hidden', beside ? '@min-[308px]:block' : '@min-[260px]:block')} />
    </span>
  );
}
