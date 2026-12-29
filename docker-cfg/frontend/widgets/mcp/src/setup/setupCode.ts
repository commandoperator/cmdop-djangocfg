// The setup code a signed-in person's press asks for (owner decision 6): headless, testable without React.

import type { McpServer } from '../install';

/** Where django-cfg issues the one-time code, on the MCP server's own origin. */
export const SETUP_CODE_PATH = '/agent-setup/code';

/** How long a code connects an agent (django-cfg's own limit); `codeNote` says the same in words. */
export const SETUP_CODE_LIVES_MS = 10 * 60 * 1000;

export function setupCodeUrl(server: Pick<McpServer, 'url'>): string | null {
  try {
    return `${new URL(server.url).origin}${SETUP_CODE_PATH}`;
  } catch {
    return null;
  }
}

/** The pasted line with the code the prompt tells the agent to look for ("setup code: XXXX-XXXX-XXXX"). */
export function withSetupCode(line: string, code: string): string {
  return `${line} — setup code: ${code}`;
}

/** The project said no to this connection (`oauth_grant_terms`), in its own words. */
export class SetupRefused extends Error {}

/**
 * Ask for a code with the person's bearer. `null` when there is no bearer or no code to be had (signed out, rate
 * limited, MCP off): the pill then copies the plain line and the agent signs in with OAuth. Throws `SetupRefused` when
 * the project itself says no: a sign-in would only meet the same answer.
 */
export async function fetchSetupCode(url: string | null, token: string | null | undefined, call: typeof fetch = fetch, choice?: unknown): Promise<string | null> {
  if (!url || !token) return null;
  try {
    const response = await call(url, {
      method: 'POST',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${token}`, ...(choice === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(choice === undefined ? {} : { body: JSON.stringify({ choice }) }),
    });
    const body = (await response.json().catch(() => null)) as { code?: unknown; error?: unknown; error_description?: unknown } | null;
    if (response.status === 403 && body?.error === 'refused' && typeof body.error_description === 'string') throw new SetupRefused(body.error_description.slice(0, 300));
    if (!response.ok || !body) return null;
    return typeof body.code === 'string' && /^[A-Z0-9-]{8,32}$/.test(body.code) ? body.code : null;
  } catch (error) {
    if (error instanceof SetupRefused) throw error;
    return null;
  }
}

/**
 * Copy a line that is still being made. A browser that keeps the press's permission across the wait (Safari needs
 * this) gets a `ClipboardItem` holding the promise; otherwise the text is written once it is ready. Resolves the
 * text and whether it reached the clipboard.
 */
export async function copyWhenReady(make: Promise<string>, write: (text: string) => Promise<boolean>): Promise<{ text: string; copied: boolean }> {
  const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
  if (clipboard?.write && typeof ClipboardItem !== 'undefined') {
    try {
      await clipboard.write([new ClipboardItem({ 'text/plain': make.then((text) => new Blob([text], { type: 'text/plain' })) })]);
      return { text: await make, copied: true };
    } catch {
      // fall through: write the finished text the ordinary way
    }
  }
  const text = await make;
  return { text, copied: await write(text) };
}
