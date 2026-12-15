import type { PanelChoices } from './resolve';

/**
 * The user's panel choices in one cookie, so a server render can start from them (no flash).
 *
 * Compact: `{"menu":[1,0,3]}` is open, not pinned, choice #3; `null` in the first slot means no open/close choice.
 * Anything unreadable is ignored: a broken cookie must never break the shell.
 */
export function serializePanelChoices(choices: PanelChoices): string {
  const compact: Record<string, [0 | 1 | null, 0 | 1, number]> = {};
  for (const [id, choice] of Object.entries(choices)) {
    compact[id] = [choice.open === undefined ? null : choice.open ? 1 : 0, choice.pinned ? 1 : 0, choice.at];
  }
  return encodeURIComponent(JSON.stringify(compact));
}

export function parsePanelChoices(value: string | null | undefined): PanelChoices {
  if (!value) return {};
  try {
    const raw = JSON.parse(decodeURIComponent(value)) as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const choices: Record<string, { open?: boolean; pinned?: boolean; at: number }> = {};
    for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
      if (!/^[\w-]{1,40}$/.test(id) || !Array.isArray(entry) || entry.length !== 3) continue;
      const [open, pinned, at] = entry as unknown[];
      if (typeof at !== 'number' || !Number.isFinite(at)) continue;
      choices[id] = {
        ...(open === 1 ? { open: true } : open === 0 ? { open: false } : {}),
        ...(pinned === 1 ? { pinned: true } : {}),
        at,
      };
    }
    return choices;
  } catch {
    return {};
  }
}

/** The named cookie's value from a `Cookie` header or `document.cookie`. */
export function readPanelCookie(cookieHeader: string | null | undefined, name: string): PanelChoices {
  if (!cookieHeader) return {};
  for (const part of cookieHeader.split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) return parsePanelChoices(part.slice(index + 1).trim());
  }
  return {};
}
