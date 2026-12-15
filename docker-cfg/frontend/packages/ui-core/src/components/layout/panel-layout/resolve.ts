/**
 * The layout arbiter's rules, as a pure function.
 *
 * Several panels (a menu, a page side panel, an assistant) share one width.
 * Each declares what it wants by default, what it shows when it gives way, and
 * how early it gives way. The user's own choices sit on top. `resolvePanels`
 * turns all of that plus the available width into what each panel shows now.
 * It holds no state and touches no DOM, so every rule is a unit test.
 *
 * Three ways a panel ends up not fully open, kept apart on purpose:
 * - CLOSED: the user (or the default) does not want it. It shows `closedMode`.
 * - YIELDED to a panel: a `yieldsTo` panel opened after the last time the user
 *   touched this one. It shows `collapsedMode` and comes back when that panel
 *   closes.
 * - YIELDED to space: it is wanted, but the row is too narrow. It shows
 *   `collapsedMode` and comes back when the width returns. A wanted panel is
 *   never dropped silently.
 */

export type PageKind = 'home' | 'primary' | 'secondary';

/** What a panel shows when it is not open inline. `rail` keeps a narrow strip; the others take no row width. */
export type PanelMode = 'open' | 'rail' | 'hidden' | 'floating' | 'sheet';

export type CollapsedMode = Exclude<PanelMode, 'open'>;

/** A mode that may differ on a phone (e.g. floating on a narrow desktop, a sheet on a phone). */
export type ModeByDevice = CollapsedMode | { default: CollapsedMode; phone?: CollapsedMode };

export interface PanelSpec {
  id: string;
  /** Open unless the user said otherwise. A boolean, or per page kind (the menu: open on home only). */
  defaultOpen?: boolean | Partial<Record<PageKind, boolean>>;
  /** Inline width in px when open. */
  size: number;
  /** Inline width in px in `rail` mode. */
  railSize?: number;
  /** Lower gives way first when the row is too narrow. */
  priority: number;
  /** What giving way looks like. */
  collapsedMode: ModeByDevice;
  /** What a closed panel shows. Default `hidden`. */
  closedMode?: ModeByDevice;
  /** Collapse while any of these panels is open, unless the user touched this one since, or pinned it. */
  yieldsTo?: readonly string[];
  /** On a phone an open panel is not inline; it shows this. Default `sheet`. */
  phoneMode?: CollapsedMode;
  /** Mod+key toggles it (the menu keeps `b`). */
  shortcut?: string;
}

/** A user's own choice for one panel. `at` orders choices: a later one wins. */
export interface PanelChoice {
  open?: boolean;
  pinned?: boolean;
  at: number;
}

export type PanelChoices = Readonly<Record<string, PanelChoice>>;

export type YieldReason = 'panel' | 'space' | null;

export interface PanelState {
  id: string;
  mode: PanelMode;
  /** Anything of the panel is on screen (open, a rail, floating or a sheet). */
  visible: boolean;
  /** The user or the default wants it open, whether or not it fits now. */
  wanted: boolean;
  /** Why a wanted panel is not open; a host shows "Show map" for `space`. */
  yielded: YieldReason;
  pinned: boolean;
  /** Inline width in px it takes from the row now. */
  width: number;
}

export interface ResolveInput {
  panels: readonly PanelSpec[];
  choices: PanelChoices;
  page: PageKind;
  /** Width in px the panels and the content share. */
  width: number;
  /** The content's own minimum in px (e.g. two card columns). */
  contentMinWidth?: number;
  phone?: boolean;
}

function pick(mode: ModeByDevice | undefined, phone: boolean, fallback: CollapsedMode): CollapsedMode {
  if (mode === undefined) return fallback;
  if (typeof mode === 'string') return mode;
  return (phone && mode.phone) || mode.default;
}

function defaultFor(spec: PanelSpec, page: PageKind): boolean {
  const value = spec.defaultOpen;
  if (typeof value === 'boolean') return value;
  if (value === undefined) return false;
  return value[page] ?? false;
}

function inlineWidth(mode: PanelMode, spec: PanelSpec): number {
  if (mode === 'open') return spec.size;
  if (mode === 'rail') return spec.railSize ?? 0;
  return 0;
}

export function resolvePanels(input: ResolveInput): Record<string, PanelState> {
  const { panels, choices, page, width, contentMinWidth = 0, phone = false } = input;
  const byId = new Map(panels.map((spec) => [spec.id, spec]));

  // 1. What each panel wants, before any rule.
  const wanted = new Map<string, boolean>();
  for (const spec of panels) {
    const choice = choices[spec.id];
    wanted.set(spec.id, choice?.open ?? (choice?.pinned ? true : defaultFor(spec, page)));
  }

  // 2. Yield to other panels: a cause that opened after this panel's last choice wins, unless it is pinned.
  const yieldedToPanel = new Set<string>();
  for (const spec of panels) {
    if (!wanted.get(spec.id) || !spec.yieldsTo?.length) continue;
    const choice = choices[spec.id];
    if (choice?.pinned) continue;
    const touchedAt = choice?.at ?? -1;
    const cause = spec.yieldsTo.some((id) => {
      if (!byId.has(id) || !wanted.get(id)) return false;
      return (choices[id]?.at ?? 0) > touchedAt;
    });
    if (cause) yieldedToPanel.add(spec.id);
  }

  // On a phone nothing is inline and panels open over the page, so a default never opens one and only the panel
  // the user opened last is shown: a phone has room for one sheet.
  const phoneShown = phone
    ? panels
        .filter((spec) => choices[spec.id]?.open || choices[spec.id]?.pinned)
        .sort((a, b) => (choices[b.id]!.at ?? 0) - (choices[a.id]!.at ?? 0))[0]?.id
    : undefined;

  const states: Record<string, PanelState> = {};
  const collapsed = (spec: PanelSpec) => pick(spec.collapsedMode, phone, 'hidden');
  const closed = (spec: PanelSpec) => pick(spec.closedMode, phone, 'hidden');

  for (const spec of panels) {
    const want = wanted.get(spec.id) ?? false;
    let mode: PanelMode;
    let yielded: YieldReason = null;
    if (!want) mode = closed(spec);
    else if (yieldedToPanel.has(spec.id)) {
      mode = collapsed(spec);
      yielded = 'panel';
    } else if (phone) mode = spec.id === phoneShown ? (spec.phoneMode ?? 'sheet') : closed(spec);
    else mode = 'open';
    states[spec.id] = {
      id: spec.id,
      mode,
      visible: mode !== 'hidden',
      wanted: want,
      yielded,
      pinned: choices[spec.id]?.pinned ?? false,
      width: 0,
    };
  }

  // 3. Fit the row. The panel the user opened most recently is kept longest, then pinned panels; the rest give way
  // by priority.
  if (!phone) {
    const used = () =>
      contentMinWidth + panels.reduce((sum, spec) => sum + inlineWidth(states[spec.id]!.mode, spec), 0);
    const latestOpen = panels
      .filter((spec) => states[spec.id]!.mode === 'open' && choices[spec.id]?.open)
      .sort((a, b) => (choices[b.id]!.at ?? 0) - (choices[a.id]!.at ?? 0))[0]?.id;
    const order = panels
      .filter((spec) => states[spec.id]!.mode === 'open')
      .sort((a, b) => {
        if (a.id === latestOpen) return 1;
        if (b.id === latestOpen) return -1;
        const pinA = choices[a.id]?.pinned ? 1 : 0;
        const pinB = choices[b.id]?.pinned ? 1 : 0;
        return pinA - pinB || a.priority - b.priority;
      });
    for (const spec of order) {
      if (used() <= width) break;
      const state = states[spec.id]!;
      state.mode = collapsed(spec);
      state.visible = state.mode !== 'hidden';
      state.yielded = 'space';
    }
  }

  for (const spec of panels) states[spec.id]!.width = phone ? 0 : inlineWidth(states[spec.id]!.mode, spec);
  return states;
}

export type PanelAction = 'open' | 'close' | 'toggle' | 'pin' | 'unpin';

/** Shown to the user as open: inline, floating or as a sheet (a rail or nothing is not). */
export function isShownOpen(mode: PanelMode): boolean {
  return mode === 'open' || mode === 'floating' || mode === 'sheet';
}

/**
 * The user's choices after one action. `toggle` flips what the panel SHOWS, the
 * same thing a toggle's aria-expanded says: a panel yielded to a rail or hidden
 * opens; an open, floating or sheet panel closes.
 */
export function applyPanelAction(
  choices: PanelChoices,
  id: string,
  action: PanelAction,
  at: number,
  current?: PanelState,
): PanelChoices {
  const previous = choices[id];
  const pinned = previous?.pinned ?? false;
  let open = previous?.open;
  let nextPinned = pinned;
  switch (action) {
    case 'open':
      open = true;
      break;
    case 'close':
      open = false;
      nextPinned = false;
      break;
    case 'toggle':
      open = !(current ? isShownOpen(current.mode) : (previous?.open ?? false));
      if (!open) nextPinned = false;
      break;
    case 'pin':
      open = true;
      nextPinned = true;
      break;
    case 'unpin':
      nextPinned = false;
      break;
  }
  return { ...choices, [id]: { open, pinned: nextPinned || undefined, at } };
}

/** The sequence number for the next choice. */
export function nextChoiceAt(choices: PanelChoices): number {
  return Object.values(choices).reduce((max, choice) => Math.max(max, choice.at), 0) + 1;
}
