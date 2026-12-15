import { createContext, useContext } from 'react'

/**
 * Where the player's keys listen: `document` (the page has one player), `player` (only while focus is inside it: a
 * lightbox or a feed whose own arrows change slides), `off`.
 */
export type HotkeyScope = 'document' | 'player' | 'off'

export const HotkeyScopeContext = createContext<HotkeyScope>('document')

/** The props every skin hotkey takes from the scope. */
export function useHotkeyTarget(): { target: 'document' | 'player'; off: boolean } {
  const scope = useContext(HotkeyScopeContext)
  return { target: scope === 'player' ? 'player' : 'document', off: scope === 'off' }
}
