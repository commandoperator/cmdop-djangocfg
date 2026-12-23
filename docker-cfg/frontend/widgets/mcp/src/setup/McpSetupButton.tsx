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
import { copyWhenReady, fetchSetupCode, setupCodeUrl, withSetupCode } from './setupCode';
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
 * If the browser refuses the clipboard, the line appears below to copy by hand.
 */
export function McpSetupButton({ server: partial, promptUrl, onDismiss, locale, className }: McpSetupButtonProps) {
  const copy = useMcpCopy(locale).setup;
  const server = resolveMcpServer(partial);
  const name = useServerName(server.url, Boolean(partial?.name)) ?? server.name;
  const line = setupPromptText(copy.prompt, name, setupPromptUrl(server, promptUrl));
  const { isAuthenticated, freshToken } = useAuth();
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [text, setText] = useState(line);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const press = async () => {
    if (busy.current) return;
    busy.current = true;
    clearTimeout(timer.current);
    const make = isAuthenticated
      ? freshToken().catch(() => null).then((token) => fetchSetupCode(setupCodeUrl(server), token)).then((code) => (code ? withSetupCode(line, code) : line))
      : Promise.resolve(line);
    try {
      const { text: made, copied } = await copyWhenReady(make, copyText);
      setText(made);
      if (copied) {
        setState('copied');
        timer.current = setTimeout(() => setState('idle'), COPIED_FOR_MS);
      } else {
        setState('failed');
      }
    } finally {
      busy.current = false;
    }
  };

  return (
    <div className={['flex flex-col items-center gap-2', className].filter(Boolean).join(' ')}>
      <div className="flex items-center gap-2">
        <TooltipHint tooltip={isAuthenticated ? copy.tooltipSignedIn : copy.tooltip}>
          <Button
            type="button"
            variant="outline"
            onClick={() => void press()}
            className="h-11 gap-3 rounded-full px-5 text-sm font-medium"
          >
            {state === 'copied' ? (
              <>
                <Check className="size-4" aria-hidden />
                {copy.copied}
              </>
            ) : (
              <>
                {copy.button.replace('{name}', name)}
                <span className="flex items-center gap-1.5" aria-hidden>
                  <ClaudeColorIcon className={ICON} />
                  <CodexIcon className={ICON} />
                  <OpenAIIcon className={ICON} />
                  <CursorIcon className={ICON} />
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
