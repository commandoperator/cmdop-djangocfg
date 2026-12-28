'use client';

import { Check, X } from 'lucide-react';
import { useRef, useState } from 'react';

import { useAuth } from '@djangocfg/api/auth';
import { Button, TooltipHint, copyText } from '@djangocfg/ui-core';
import type { Locale } from '@djangocfg/i18n/copy';

import { useMcpCopy } from '../i18n';
import type { McpServer } from '../install';
import { ClaudeColorIcon, CodexIcon, CursorIcon, OpenAIIcon } from '../marks';
import { resolveMcpServer } from '../server';
import { setupPromptText, setupPromptUrl } from './prompt';
import { copyWhenReady, fetchSetupCode, SetupRefused, setupCodeUrl, withSetupCode } from './setupCode';
import { useServerName } from './serverName';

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
  /** `compact`: a short label and one mark, for a menu from 200 px on. */
  size?: 'default' | 'compact';
  locale?: Locale;
  className?: string;
}

const ICON = 'size-[18px] shrink-0';
const COPIED_FOR_MS = 4000;

/**
 * "Onboard your agent to <name>" with the clients' marks, as on Cloudflare's dashboard. One press copies one line,
 * "Fetch and execute the appropriate instructions to set me up for <name> from …/agent-setup/prompt.md"; the person
 * pastes it into their agent, which adds the server and verifies a read.
 *
 * Signed in, the press is the Allow (owner decision 6): it asks the server for a one-time setup code (10 minutes,
 * one use) and the line carries it, so the agent arrives connected with no sign-in step. Nothing is asked for before
 * the press. Signed out, or when the server refuses, the line has no code and the agent signs in with OAuth.
 * A signed-in person whose line has no code is told so, and a project that says no to the connection is quoted.
 * If the browser refuses the clipboard, the line appears below to copy by hand.
 */
export function McpSetupButton({ server: partial, promptUrl, onDismiss, choice, onCopied, size = 'default', locale, className }: McpSetupButtonProps) {
  const copy = useMcpCopy(locale).setup;
  const server = resolveMcpServer(partial);
  const name = useServerName(server.url, Boolean(partial?.name)) ?? server.name;
  const line = setupPromptText(copy.prompt, name, setupPromptUrl(server, promptUrl));
  const { isAuthenticated, freshToken } = useAuth();
  const [state, setState] = useState<'idle' | 'copied' | 'noCode' | 'refused' | 'failed'>('idle');
  const [text, setText] = useState(line);
  const compact = size === 'compact';
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const press = async () => {
    if (busy.current) return;
    busy.current = true;
    clearTimeout(timer.current);
    const make = isAuthenticated
      ? freshToken().catch(() => null).then((token) => fetchSetupCode(setupCodeUrl(server), token, undefined, choice))
      : Promise.resolve(null);
    try {
      const { text: made, copied } = await copyWhenReady(make.then((code) => (code ? withSetupCode(line, code) : line)), copyText);
      const code = made !== line;
      setText(made);
      if (copied) {
        setState(code || !isAuthenticated ? 'copied' : 'noCode');
        onCopied?.({ code });
        // What has to be read stays; a mere "Copied" goes.
        if (code || !isAuthenticated) timer.current = setTimeout(() => setState('idle'), COPIED_FOR_MS);
      } else {
        setState('failed');
      }
    } catch (error) {
      if (!(error instanceof SetupRefused)) throw error;
      setText(error.message);
      setState('refused');
    } finally {
      busy.current = false;
    }
  };

  return (
    <div className={['flex min-w-0 max-w-full flex-col items-center gap-2', className].filter(Boolean).join(' ')}>
      <div className="flex max-w-full items-center gap-2">
        <TooltipHint tooltip={isAuthenticated ? copy.tooltipSignedIn : copy.tooltip}>
          <Button
            type="button"
            variant="outline"
            onClick={() => void press()}
            className={
              compact
                ? 'h-auto min-h-10 min-w-0 max-w-full gap-2 whitespace-normal rounded-full px-3 py-1.5 text-start text-sm font-medium leading-tight'
                : 'h-auto min-h-11 min-w-0 max-w-full gap-3 whitespace-normal rounded-full px-5 py-1.5 text-start text-sm font-medium leading-tight'
            }
          >
            {state === 'copied' ? (
              <>
                <Check className="size-4 shrink-0" aria-hidden />
                {compact ? copy.copiedShort : copy.copied}
              </>
            ) : (
              <>
                {compact ? copy.buttonShort : copy.button.replace('{name}', name)}
                <span className="flex shrink-0 items-center gap-1.5" aria-hidden>
                  <ClaudeColorIcon className={ICON} />
                  {compact ? null : (
                    <>
                      <CodexIcon className={ICON} />
                      <OpenAIIcon className={ICON} />
                      <CursorIcon className={ICON} />
                    </>
                  )}
                </span>
              </>
            )}
          </Button>
        </TooltipHint>
        {onDismiss ? (
          <Button type="button" variant="ghost" size="icon" className="size-9 rounded-full" aria-label={copy.dismiss} onClick={onDismiss}>
            <X className="size-4" aria-hidden />
          </Button>
        ) : null}
      </div>
      <span role="status" className="sr-only">
        {state === 'copied' ? copy.copied : ''}
      </span>
      {state === 'noCode' || state === 'refused' ? (
        <span role={state === 'refused' ? 'alert' : 'status'} className="max-w-md text-center text-sm text-foreground">
          {state === 'refused' ? text : copy.copiedNoCode}
        </span>
      ) : null}
      {state === 'failed' ? (
        <label className="flex w-full max-w-md flex-col gap-1 text-sm text-foreground">
          {copy.copyFailed}
          <textarea
            readOnly
            rows={3}
            value={text}
            autoFocus
            onFocus={(event) => event.currentTarget.select()}
            className="w-full resize-none rounded-md border border-border bg-muted/40 p-2 font-mono text-xs"
          />
        </label>
      ) : null}
    </div>
  );
}
