// What the setup button copies, without React: testable headless.

import type { McpServer } from '../install';

/** Where django-cfg serves the setup instructions an agent fetches. */
export const SETUP_PROMPT_PATH = '/agent-setup/prompt.md';

/** The instructions page on the MCP server's own origin, unless the project serves it elsewhere. */
export function setupPromptUrl(server: Pick<McpServer, 'url'>, override?: string): string {
  if (override) return override;
  try {
    return `${new URL(server.url).origin}${SETUP_PROMPT_PATH}`;
  } catch {
    return SETUP_PROMPT_PATH;
  }
}

/** The text the person pastes into an agent: one line, no key, no callback, no state. */
export function setupPromptText(template: string, name: string, url: string): string {
  return template.replace('{name}', name).replace('{url}', url);
}
