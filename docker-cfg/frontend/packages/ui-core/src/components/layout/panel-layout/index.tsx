"use client"

import * as React from 'react'

import { cn } from '../../../lib/utils'
import { useMediaQuery } from '../../../hooks/media'
import { readPanelCookie, serializePanelChoices } from './cookie'
import {
  applyPanelAction,
  isShownOpen,
  nextChoiceAt,
  resolvePanels,
  type PageKind,
  type PanelAction,
  type PanelChoices,
  type PanelSpec,
  type PanelState,
} from './resolve'

export * from './resolve'
export { parsePanelChoices, readPanelCookie, serializePanelChoices } from './cookie'

const DEFAULT_COOKIE = 'panel_layout'
const PHONE_QUERY = '(max-width: 639px)'

type PanelLayoutContextValue = {
  states: Record<string, PanelState>
  specs: Record<string, PanelSpec>
  choices: PanelChoices
  page: PageKind
  phone: boolean
  width: number
  reducedMotion: boolean
  act: (id: string, action: PanelAction) => void
  register: (id: string, part: 'panel' | 'toggle', element: HTMLElement | null) => void
  domId: (id: string) => string
}

const PanelLayoutContext = React.createContext<PanelLayoutContextValue | null>(null)

export interface PanelLayoutProviderProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The panels sharing the row, with their rules. Keep the array stable (module scope or `useMemo`). */
  panels: readonly PanelSpec[]
  /** The kind of page shown now; panels may default open on one kind only. */
  page?: PageKind
  /** The content's own minimum width in px (e.g. two card columns). */
  contentMinWidth?: number
  /** Width in px the panels share. Default: the viewport's. Pass a measured container width when the row is not the viewport. */
  width?: number
  /** The width a server render assumes. */
  ssrWidth?: number
  /** Choices read on the server (`readPanelCookie(cookieHeader, cookieName)`), so the first render matches. */
  initialChoices?: PanelChoices
  /** One cookie per app. */
  cookieName?: string
  /** Seconds the choices last. Default: the browser session ("for the visit"). */
  cookieMaxAge?: number
  /** Where panels stop being inline and open as sheets. */
  phoneQuery?: string
}

function subscribeResize(onChange: () => void) {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

function useViewportWidth(ssrWidth: number): number {
  return React.useSyncExternalStore(
    subscribeResize,
    () => window.innerWidth,
    () => ssrWidth,
  )
}

/**
 * Decides which of several panels (a menu, a side panel, an assistant) get the row's width.
 *
 * Every panel's state comes from `resolvePanels`: its default for this page, the user's own choices (kept in a
 * cookie), the panels it gives way to, and the width left. A wanted panel that does not fit is shown collapsed and
 * comes back by itself; it is never dropped. The wrapper exposes each panel's inline width as `--panel-<id>-w` and
 * its mode as `data-panel-<id>`, so CSS can lay the row out without reading state.
 */
export const PanelLayoutProvider = React.forwardRef<HTMLDivElement, PanelLayoutProviderProps>(
  (
    {
      panels,
      page = 'primary',
      contentMinWidth = 0,
      width: widthProp,
      ssrWidth = 1280,
      initialChoices,
      cookieName = DEFAULT_COOKIE,
      cookieMaxAge,
      phoneQuery = PHONE_QUERY,
      className,
      style,
      children,
      ...props
    },
    ref,
  ) => {
    const viewport = useViewportWidth(ssrWidth)
    const width = widthProp ?? viewport
    const phone = useMediaQuery(phoneQuery)
    const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
    const baseId = React.useId()

    const [choices, setChoices] = React.useState<PanelChoices>(() => initialChoices ?? {})
    // Without server-read choices, pick up the cookie after mount (the first frame shows the defaults).
    React.useEffect(() => {
      if (initialChoices || typeof document === 'undefined') return
      const stored = readPanelCookie(document.cookie, cookieName)
      if (Object.keys(stored).length) setChoices(stored)
    }, [initialChoices, cookieName])

    const states = React.useMemo(
      () => resolvePanels({ panels, choices, page, width, contentMinWidth, phone }),
      [panels, choices, page, width, contentMinWidth, phone],
    )
    const specs = React.useMemo(() => Object.fromEntries(panels.map((spec) => [spec.id, spec])), [panels])

    const statesRef = React.useRef(states)
    statesRef.current = states
    const lastActed = React.useRef<string | null>(null)

    const act = React.useCallback(
      (id: string, action: PanelAction) => {
        lastActed.current = id
        setChoices((current) => {
          const next = applyPanelAction(current, id, action, nextChoiceAt(current), statesRef.current[id])
          if (typeof document !== 'undefined') {
            const age = cookieMaxAge === undefined ? '' : `; max-age=${cookieMaxAge}`
            document.cookie = `${cookieName}=${serializePanelChoices(next)}; path=/; samesite=lax${age}`
          }
          return next
        })
      },
      [cookieName, cookieMaxAge],
    )

    // Elements, for focus: a panel that collapses on its own (not by the user's action on it) hands focus to its toggle.
    const elements = React.useRef(new Map<string, { panel?: HTMLElement | null; toggle?: HTMLElement | null }>())
    const register = React.useCallback((id: string, part: 'panel' | 'toggle', element: HTMLElement | null) => {
      const entry = elements.current.get(id) ?? {}
      entry[part] = element
      elements.current.set(id, entry)
    }, [])
    const previous = React.useRef(states)
    React.useEffect(() => {
      const before = previous.current
      previous.current = states
      const acted = lastActed.current
      lastActed.current = null
      if (typeof document === 'undefined') return
      for (const [id, state] of Object.entries(states)) {
        if (id === acted || before[id]?.mode !== 'open' || state.mode === 'open') continue
        const { panel, toggle } = elements.current.get(id) ?? {}
        if (panel && toggle && panel.contains(document.activeElement)) toggle.focus()
      }
    }, [states])

    // Mod+key shortcuts declared by the panels.
    React.useEffect(() => {
      const keyed = panels.filter((spec) => spec.shortcut)
      if (!keyed.length) return
      const onKey = (event: KeyboardEvent) => {
        if (!(event.metaKey || event.ctrlKey)) return
        const spec = keyed.find((item) => item.shortcut === event.key)
        if (!spec) return
        event.preventDefault()
        act(spec.id, 'toggle')
      }
      window.addEventListener('keydown', onKey)
      return () => window.removeEventListener('keydown', onKey)
    }, [panels, act])

    const domId = React.useCallback((id: string) => `${baseId}-panel-${id}`, [baseId])

    const value = React.useMemo<PanelLayoutContextValue>(
      () => ({ states, specs, choices, page, phone, width, reducedMotion, act, register, domId }),
      [states, specs, choices, page, phone, width, reducedMotion, act, register, domId],
    )

    const vars: Record<string, string> = {}
    const data: Record<string, string> = {}
    for (const state of Object.values(states)) {
      vars[`--panel-${state.id}-w`] = `${state.width}px`
      data[`data-panel-${state.id}`] = state.mode
    }

    return (
      <PanelLayoutContext.Provider value={value}>
        <div
          ref={ref}
          data-slot="panel-layout"
          data-reduced-motion={reducedMotion || undefined}
          className={cn(className)}
          style={{ ...vars, ...style } as React.CSSProperties}
          {...data}
          {...props}
        >
          {children}
        </div>
      </PanelLayoutContext.Provider>
    )
  },
)
PanelLayoutProvider.displayName = 'PanelLayoutProvider'

/** The arbiter, or null outside one (lets a component work with or without it). */
export function usePanelLayoutOptional() {
  return React.useContext(PanelLayoutContext)
}

/** The whole layout: every panel's state, the page kind, phone, width, reduced motion, and `act(id, action)`. */
export function usePanelLayout() {
  const context = React.useContext(PanelLayoutContext)
  if (!context) throw new Error('usePanelLayout must be used within a PanelLayoutProvider.')
  const { register: _register, domId: _domId, specs: _specs, ...rest } = context
  return rest
}

export interface UsePanelResult extends PanelState {
  open: () => void
  close: () => void
  toggle: () => void
  pin: () => void
  unpin: () => void
  /** Spread on the button that opens and closes the panel. */
  toggleProps: {
    'aria-expanded': boolean
    'aria-controls': string
    onClick: () => void
    ref: (element: HTMLElement | null) => void
  }
  /** Spread on the panel's root element. */
  panelProps: {
    id: string
    'data-panel': string
    'data-panel-mode': PanelState['mode']
    hidden: boolean | undefined
    ref: (element: HTMLElement | null) => void
  }
}

/** One panel's state and actions. The id must be one of the provider's panels. */
export function usePanel(id: string): UsePanelResult {
  const context = React.useContext(PanelLayoutContext)
  const act = context?.act
  const register = context?.register
  const actions = React.useMemo(
    () => ({
      open: () => act?.(id, 'open'),
      close: () => act?.(id, 'close'),
      toggle: () => act?.(id, 'toggle'),
      pin: () => act?.(id, 'pin'),
      unpin: () => act?.(id, 'unpin'),
    }),
    [act, id],
  )
  const panelRef = React.useCallback((element: HTMLElement | null) => register?.(id, 'panel', element), [register, id])
  const toggleRef = React.useCallback((element: HTMLElement | null) => register?.(id, 'toggle', element), [register, id])
  if (!context) throw new Error('usePanel must be used within a PanelLayoutProvider.')
  const state = context.states[id]
  if (!state) throw new Error(`usePanel: no panel "${id}" in the PanelLayoutProvider.`)
  const { domId } = context
  return {
    ...state,
    ...actions,
    toggleProps: {
      'aria-expanded': isShownOpen(state.mode),
      'aria-controls': domId(id),
      onClick: actions.toggle,
      ref: toggleRef,
    },
    panelProps: {
      id: domId(id),
      'data-panel': id,
      'data-panel-mode': state.mode,
      hidden: state.mode === 'hidden' ? true : undefined,
      ref: panelRef,
    },
  }
}
