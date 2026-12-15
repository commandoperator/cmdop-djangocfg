// Pure: no React, no DOM, so `node --test` runs it.

/**
 * A list of things to play one after another that the host may give the skin ( W5: a series' episodes). The package knows nothing of what
 * a row is: the host names everything in the page language and carries out a pick (an episode switch is a new session that only the page can build).
 */

/** One row, shaped like `PlaylistListItem` (read structurally, so this module stays import-free). */
export interface PlaylistRow {
  id: string;
  name: string;
  detail?: string | undefined;
  badge?: string | undefined;
  mark?: string | undefined;
  disabled?: boolean | undefined;
  heading?: boolean | undefined;
}

/** A step to the next or the previous row: its words and the switch. */
export interface PlaylistStep {
  /** "Next episode" / "Previous episode": the control's name. */
  label: string;
  /** What it plays ("S1 E4 · Pilot"): the tooltip and the screen-reader name after the label. */
  detail?: string | undefined;
  go(): void;
}

/** The groups the rows are split into (seasons): a picker over the list. Picking one changes which rows the host gives. */
export interface PlaylistGroups {
  /** The picker's name ("Season 1"), also the back row's. */
  title: string;
  items: readonly PlaylistRow[];
  selectedId?: string | undefined;
  onSelect(id: string): void;
}

export interface PlaylistSource {
  /** The button's and the panel's name ("Episodes"). */
  label: string;
  /** The rows of the group shown. */
  items: readonly PlaylistRow[];
  /** The row playing, drawn as checked. */
  selectedId?: string | undefined;
  onSelect(id: string): void;
  groups?: PlaylistGroups | undefined;
  /** Absent or null: no next (the last row), no control, `Shift+N` does nothing. */
  next?: PlaylistStep | null | undefined;
  /** Absent or null: no previous (the first row); it is in the panel only (the bar stays short on a phone) and on `Shift+P`. */
  prev?: PlaylistStep | null | undefined;
}

export const NEXT_KEYS = 'Shift+N';
export const PREV_KEYS = 'Shift+P';

const pickable = (rows: readonly PlaylistRow[]): number => rows.filter((row) => !row.heading).length;

/** The panel is offered when it is a real choice: two or more rows, or two or more groups to pick from. */
export function showsPanel(source: PlaylistSource | null | undefined): source is PlaylistSource {
  if (!source) return false;
  return pickable(source.items) > 1 || pickable(source.groups?.items ?? []) > 1;
}

/** The group picker is drawn only with two or more groups. */
export const showsGroups = (source: PlaylistSource): boolean => pickable(source.groups?.items ?? []) > 1;

/** The accessible name of a step: "Next episode, S1 E4 · Pilot". */
export const stepName = (step: PlaylistStep): string => (step.detail ? `${step.label}, ${step.detail}` : step.label);

/** A pick of a row: carried out unless it is the playing one, a heading, a disabled row or unknown. */
export function pickRow(source: PlaylistSource, id: string): boolean {
  if (id === source.selectedId) return false;
  const row = source.items.find((item) => item.id === id);
  if (!row || row.heading || row.disabled) return false;
  source.onSelect(id);
  return true;
}
