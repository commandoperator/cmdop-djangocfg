"use client"

import * as React from 'react'
import { ChevronDown, ChevronUp, ChevronsUpDown, Search } from 'lucide-react'

import { cn } from '../../../lib/utils'

/*
 * The macOS window kit: macOS Mail / Finder building blocks (not iOS Settings) on theme tokens. Styles:
 * `styles/css/utilities/mac-window.css`. Every control has a visible or an accessible name; nothing is drawn as
 * interactive without a handler.
 */

// ── Columns ────────────────────────────────────────────────────────────────────────────────────────────

export interface SplitViewProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The columns' widths, as `grid-template-columns` (e.g. `"220px 360px 1fr"`). */
  columns: string
}

/**
 * The window's columns (sidebar · list · content, and an optional side panel). The view is as tall as the screen
 * (minus `--layout-bar-height`; override with `--mac-split-height`) and every column scrolls on its own, never the
 * page. Under 760px it becomes one column and the page scrolls: mark the columns that step aside there with
 * `narrow="hide"`.
 * @deprecated Moves to the product that uses it (2026-12-15). The framework's column layout is `PanelLayoutProvider`; removed in a later release.
 */
export const SplitView = React.forwardRef<HTMLDivElement, SplitViewProps>(({ columns, className, style, ...props }, ref) => (
  <div ref={ref} className={cn('mac-split', className)} style={{ gridTemplateColumns: columns, ...style }} {...props} />
))
SplitView.displayName = 'SplitView'

export interface PaneProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'section' | 'article' | 'aside' | 'main' | 'div'
  /** Under 760px (one column): `hide` steps this column aside, so the phone shows one column at a time. */
  narrow?: 'show' | 'hide'
}

/** A column whose head (a `WindowToolbar`, filters) stays put while its `PaneScroll` body scrolls. @deprecated Moves to the product that uses it (2026-12-15). The framework's column layout is `PanelLayoutProvider`; removed in a later release. */
export const Pane = React.forwardRef<HTMLElement, PaneProps>(({ as: Tag = 'section', narrow, className, ...props }, ref) => (
  <Tag ref={ref as React.Ref<HTMLDivElement>} data-narrow={narrow} className={cn('mac-pane', className)} {...props} />
))
Pane.displayName = 'Pane'

/** The scrolling body of a `Pane`. It takes focus, so text-only content scrolls with the arrow keys. @deprecated Moves to the product that uses it (2026-12-15). The framework's column layout is `PanelLayoutProvider`; removed in a later release. */
export const PaneScroll = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, tabIndex = 0, ...props }, ref) => (
    <div ref={ref} tabIndex={tabIndex} className={cn('mac-pane-scroll', className)} {...props} />
  ),
)
PaneScroll.displayName = 'PaneScroll'

// ── Source list (Mail's sidebar) ────────────────────────────────────────────────────────────────────────

export interface SourceListProps extends Omit<React.HTMLAttributes<HTMLElement>, 'children'> {
  /** The navigation's accessible name. */
  label: string
  /** The row on top (the app or account name). */
  header?: React.ReactNode
  /** Items pinned under the list (settings, help). */
  footer?: React.ReactNode
  /** The hairline band above the footer. Default `true`; Mail's sidebar has none (`false`). */
  footerDivider?: boolean
  narrow?: 'show' | 'hide'
  children: React.ReactNode
}

/** Mail's sidebar: small grey group headings, accent-tinted symbols, grey counts, one neutral selection. */
export function SourceList({ label, header, footer, footerDivider = true, narrow, className, children, ...props }: SourceListProps) {
  return (
    <nav aria-label={label} data-narrow={narrow} className={cn('mac-source', className)} {...props}>
      {header ? <div className="mac-source-header">{header}</div> : null}
      <div className="mac-source-body">{children}</div>
      {footer ? <ul className="mac-source-footer" data-divider={footerDivider ? undefined : 'false'}>{footer}</ul> : null}
    </nav>
  )
}

export interface SourceSectionProps {
  /** The small grey heading ("Favorites", an account name). Absent: no heading. */
  title?: string
  /** Shows a disclosure chevron; the heading toggles the group. */
  collapsible?: boolean
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  children: React.ReactNode
}

export function SourceSection({ title, collapsible, defaultOpen = true, open: openProp, onOpenChange, children }: SourceSectionProps) {
  const [own, setOwn] = React.useState(defaultOpen)
  const open = openProp ?? own
  const id = React.useId()
  const toggle = () => {
    setOwn(!open)
    onOpenChange?.(!open)
  }
  return (
    <section className="mac-source-section">
      {title && collapsible ? (
        <button type="button" className="mac-source-heading" aria-expanded={open} aria-controls={id} onClick={toggle}>
          {title}
          <ChevronDown className="mac-source-chevron" aria-hidden />
        </button>
      ) : title ? (
        <h2 className="mac-source-heading">{title}</h2>
      ) : null}
      <ul id={id} hidden={collapsible && !open ? true : undefined}>{children}</ul>
    </section>
  )
}

export interface SourceItemProps {
  icon: React.ReactNode
  label: string
  /** A grey number on the right (unread, total). */
  count?: React.ReactNode
  current?: boolean
  onSelect?: () => void
  /** Renders a link instead of a button (`<a href>`); `current` then sets `aria-current="page"`. */
  href?: string
}

export function SourceItem({ icon, label, count, current, onSelect, href }: SourceItemProps) {
  const body = (
    <>
      <span className="mac-source-icon" aria-hidden>{icon}</span>
      <span className="mac-source-label">{label}</span>
      {count !== undefined && count !== null ? <span className="mac-source-count">{count}</span> : null}
    </>
  )
  return (
    <li>
      {href ? (
        <a href={href} className="mac-source-item" aria-current={current ? 'page' : undefined} onClick={onSelect}>{body}</a>
      ) : (
        <button
          type="button"
          className="mac-source-item"
          aria-current={current ? 'true' : undefined}
          onClick={onSelect}
          disabled={!onSelect && !current}
        >
          {body}
        </button>
      )}
    </li>
  )
}

// ── Window toolbar ──────────────────────────────────────────────────────────────────────────────────────

export interface WindowToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The toolbar's accessible name. */
  label: string
}

/** A 52px window toolbar row. Every column's toolbar has the same height, so together they read as one bar. */
export function WindowToolbar({ label, className, ...props }: WindowToolbarProps) {
  return <div role="toolbar" aria-label={label} className={cn('mac-toolbar', className)} {...props} />
}

/** Mail's column title: the place in bold, a quiet line under it ("12 messages, 10 unread"). */
export function ToolbarTitle({ title, subtitle, as: Tag = 'h1' }: { title: string; subtitle?: string; as?: 'h1' | 'h2' }) {
  return (
    <div className="mac-toolbar-title">
      <Tag>{title}</Tag>
      {subtitle ? <p>{subtitle}</p> : null}
    </div>
  )
}

export function ToolbarSpacer() {
  return <span className="mac-toolbar-spacer" aria-hidden />
}

/** A group of icon buttons in one capsule with hairline dividers (Reply · Reply All · Forward). Empty: not drawn. */
export function Capsule({ label, children }: { label?: string; children: React.ReactNode }) {
  const items = React.Children.toArray(children).filter(React.isValidElement)
  if (items.length === 0) return null
  return (
    <div className="mac-capsule" role="group" aria-label={label}>
      {items.map((child, index) => (
        <React.Fragment key={child.key ?? index}>
          {index > 0 ? <span className="mac-capsule-divider" aria-hidden /> : null}
          {child}
        </React.Fragment>
      ))}
    </div>
  )
}

export interface IconButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: React.ReactNode
  /** The accessible name, also the tooltip. */
  label: string
}

/** An icon button inside a `Capsule`. */
export const CapsuleButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(({ icon, label, className, ...props }, ref) => (
  <button ref={ref} type="button" aria-label={label} title={label} className={cn('mac-capsule-button', className)} {...props}>
    {icon}
  </button>
))
CapsuleButton.displayName = 'CapsuleButton'

/** A single round toolbar button: Compose, or Send with `tone="primary"`. */
export const RoundButton = React.forwardRef<HTMLButtonElement, IconButtonProps & { tone?: 'neutral' | 'primary' }>(
  ({ icon, label, tone, className, ...props }, ref) => (
    <button ref={ref} type="button" aria-label={label} title={label} data-tone={tone} className={cn('mac-round-button', className)} {...props}>
      {icon}
    </button>
  ),
)
RoundButton.displayName = 'RoundButton'

export interface ToolbarSearchProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'type'> {
  onValueChange?: (value: string) => void
  /** Also the accessible name. */
  placeholder?: string
}

/** The pill search field at the toolbar's end. */
export const ToolbarSearch = React.forwardRef<HTMLInputElement, ToolbarSearchProps>(
  ({ placeholder = 'Search', onValueChange, className, ...props }, ref) => (
    <label className={cn('mac-search', className)}>
      <Search aria-hidden />
      <input
        ref={ref}
        type="search"
        placeholder={placeholder}
        aria-label={placeholder}
        readOnly={!onValueChange && props.value !== undefined}
        onChange={(event) => onValueChange?.(event.target.value)}
        {...props}
      />
    </label>
  ),
)
ToolbarSearch.displayName = 'ToolbarSearch'

// ── Message list (Mail) ─────────────────────────────────────────────────────────────────────────────────

/** The list of `MessageRow`s, with inset hairlines between rows. @deprecated Mail-specific: moves to the product that uses it (2026-12-15); removed in a later release. */
export function MessageList({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return <ul aria-label={label} className={cn('mac-messages', className)}>{children}</ul>
}

export interface MessageRowProps {
  /** Bold first line: the sender or the name. */
  title: string
  /** Grey, right: the date or time. */
  meta?: React.ReactNode
  subject?: React.ReactNode
  /** Two grey lines at most. */
  preview?: React.ReactNode
  unread?: boolean
  /** Solid selection (`--selection`, white text). */
  current?: boolean
  onSelect?: () => void
  /** Spoken after the title for an unread row. Default "unread". */
  unreadLabel?: string
  /** After the meta on the first line: a count, an attachment mark. Not interactive (the row is one button). */
  accessory?: React.ReactNode
  /** Under the preview: short tags ("Draft ready"). Not interactive. Both slots turn white with the selection. */
  footer?: React.ReactNode
}

/** @deprecated Mail-specific: moves to the product that uses it (2026-12-15); removed in a later release. */
export function MessageRow({ title, meta, subject, preview, unread, current, onSelect, unreadLabel = 'unread', accessory, footer }: MessageRowProps) {
  return (
    <li>
      <button type="button" className="mac-message" aria-current={current ? 'true' : undefined} onClick={onSelect}>
        <span className="mac-message-dot-cell">
          {unread ? <span className="mac-message-dot" /> : null}
        </span>
        <span className="mac-message-title">
          {title}
          {unread ? <span className="sr-only">, {unreadLabel}</span> : null}
        </span>
        {meta || accessory ? (
          <span className="mac-message-meta">
            {meta}
            {accessory ? <span className="mac-message-accessory">{accessory}</span> : null}
          </span>
        ) : null}
        {subject ? <span className="mac-message-subject">{subject}</span> : null}
        {preview ? <span className="mac-message-preview">{preview}</span> : null}
        {footer ? <span className="mac-message-footer">{footer}</span> : null}
      </button>
    </li>
  )
}

// ── Form (Contacts) ─────────────────────────────────────────────────────────────────────────────────────

/** A record as macOS Contacts shows it: grey right-aligned labels in a column, values beside them. */
/** Rows render as `<dt>` / `<dd>` pairs when a `MacForm as="dl"` or a `MacFormSection as="dl"` is above them. */
const ListRows = React.createContext(false)

export type MacFormProps = React.HTMLAttributes<HTMLElement> & {
  /**
   * `dl`: read-only facts as a description list, so a screen reader pairs each label with its value. Put rows directly
   * inside (use `MacFormSection as="dl"` in a plain form for titled groups instead).
   */
  as?: 'div' | 'dl'
}

export function MacForm({ as = 'div', className, children, ...props }: MacFormProps) {
  const Tag = as
  return (
    <ListRows.Provider value={as === 'dl'}>
      <Tag className={cn('mac-form', className)} {...props}>{children}</Tag>
    </ListRows.Provider>
  )
}

/** A group of rows; a hairline separates it from the one before. `as="dl"`: its rows are a description list. */
export function MacFormSection({ title, as = 'div', children }: { title?: string; as?: 'div' | 'dl'; children: React.ReactNode }) {
  return (
    <div className="mac-form-section" role="group" aria-label={title}>
      {title ? <p className="mac-form-section-title">{title}</p> : null}
      {as === 'dl' ? (
        <ListRows.Provider value>
          <dl className="mac-form-list">{children}</dl>
        </ListRows.Provider>
      ) : (
        children
      )}
    </div>
  )
}

/** One row: the label, and the value (text, a link, or a field; give a field `aria-label` or an `id` + `htmlFor`). */
export function MacFormRow({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  const list = React.useContext(ListRows)
  const name = htmlFor ? <label htmlFor={htmlFor}>{label}</label> : label
  if (list) {
    return (
      <div className="mac-form-row">
        <dt className="mac-form-label">{name}</dt>
        <dd className="mac-form-value">{children}</dd>
      </div>
    )
  }
  return (
    <>
      {htmlFor ? <label className="mac-form-label" htmlFor={htmlFor}>{label}</label> : <span className="mac-form-label">{label}</span>}
      <div className="mac-form-value">{children}</div>
    </>
  )
}

// ── Compose (Mail) ──────────────────────────────────────────────────────────────────────────────────────

/** Mail's compose sheet: header fields, a format bar, the body. Put a `WindowToolbar` with a `RoundButton tone="primary"` (Send) above. */
export type ComposeFieldsProps = React.HTMLAttributes<HTMLElement> & {
  /** `dl`: a read-only envelope (To, Cc, Subject, From) as a description list. Fields only: no format bar or body inside. */
  as?: 'div' | 'dl'
}

/** @deprecated Mail-specific: moves to the product that uses it (2026-12-15); removed in a later release. */
export function ComposeFields({ as = 'div', className, children, ...props }: ComposeFieldsProps) {
  const Tag = as
  return (
    <ListRows.Provider value={as === 'dl'}>
      <Tag className={cn('mac-compose', className)} {...props}>{children}</Tag>
    </ListRows.Provider>
  )
}

/** One header row (To, Cc, Subject, From): the grey label inline, the value after it, a full-width hairline below. @deprecated Mail-specific: moves to the product that uses it (2026-12-15); removed in a later release. */
export function ComposeField({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  const list = React.useContext(ListRows)
  if (list) {
    return (
      <div className="mac-compose-field">
        <dt className="mac-compose-label">{htmlFor ? <label htmlFor={htmlFor}>{label}:</label> : `${label}:`}</dt>
        <dd className="mac-compose-value">{children}</dd>
      </div>
    )
  }
  return (
    <div className="mac-compose-field">
      {htmlFor ? <label className="mac-compose-label" htmlFor={htmlFor}>{label}:</label> : <span className="mac-compose-label">{label}:</span>}
      <div className="mac-compose-value">{children}</div>
    </div>
  )
}

/** The format bar row. An editor's own toolbar placed inside loses its frame and fill (e.g. the widget-editor toolbar). @deprecated Mail-specific: moves to the product that uses it (2026-12-15); removed in a later release. */
export function FormatBar({ label = 'Format', className, children }: { label?: string; className?: string; children: React.ReactNode }) {
  return <div role="group" aria-label={label} className={cn('mac-format-bar', className)}>{children}</div>
}

/** @deprecated Mail-specific: moves to the product that uses it (2026-12-15); removed in a later release. */
export function ComposeBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('mac-compose-body', className)}>{children}</div>
}

// ── No selection ────────────────────────────────────────────────────────────────────────────────────────

/** Mail's empty reader: "No Message Selected", large, light grey, centred. */
export function NoSelection({ children }: { children: React.ReactNode }) {
  return (
    <div className="mac-no-selection" role="status">
      <p>{children}</p>
    </div>
  )
}

// ── Table (Finder list / NSTableView) ───────────────────────────────────────────────────────────────────

export interface MacTableColumn<Row> {
  key: string
  header: string
  /** The cell; absent: `row[key]` as text. */
  render?: (row: Row) => React.ReactNode
  /** Right-aligned, tabular figures. */
  numeric?: boolean
  align?: 'start' | 'end'
  /** The header sorts by this column (`onSortChange`). */
  sortable?: boolean
  /** A CSS width (`"8rem"`, `"20%"`). */
  width?: string
}

export type MacTableSort = { key: string; direction: 'ascending' | 'descending' }

export interface MacTableProps<Row> {
  /** The table's accessible name. */
  label: string
  columns: readonly MacTableColumn<Row>[]
  rows: readonly Row[]
  rowKey: (row: Row) => string
  sort?: MacTableSort
  onSortChange?: (sort: MacTableSort) => void
  /** The selected row (solid `--selection`). */
  selectedKey?: string | null
  /** Makes rows selectable: click, or Enter / Space on a focused row; ↑ ↓ move between rows. */
  onSelect?: (key: string) => void
  /** Alternating row stripes, as Finder. */
  striped?: boolean
  /** Hairline column dividers (off by default, as macOS). */
  columnDividers?: boolean
  /** Shown as one row when there are no rows. */
  empty?: React.ReactNode
  className?: string
}

/**
 * A macOS list table: small grey semibold header with a hairline, sortable headers with a chevron, compact 26px rows
 * (44px on a phone), tabular numbers on the right, a solid selection, a sticky header inside a scrolling pane.
 */
export function MacTable<Row>({
  label, columns, rows, rowKey, sort, onSortChange, selectedKey, onSelect, striped, columnDividers, empty, className,
}: MacTableProps<Row>) {
  const move = (event: React.KeyboardEvent<HTMLTableRowElement>, key: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect?.(key)
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const target = (event.key === 'ArrowDown' ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling) as HTMLTableRowElement | null
    if (target?.dataset.key) {
      target.focus()
      onSelect?.(target.dataset.key)
    }
  }
  return (
    <div className={cn('mac-table-wrap', className)}>
      <table className="mac-table" aria-label={label} data-striped={striped || undefined} data-dividers={columnDividers || undefined}>
        <colgroup>
          {columns.map((column) => <col key={column.key} style={column.width ? { width: column.width } : undefined} />)}
        </colgroup>
        <thead>
          <tr>
            {columns.map((column) => {
              const sorted = sort?.key === column.key ? sort.direction : undefined
              const align = column.align ?? (column.numeric ? 'end' : 'start')
              return (
                <th key={column.key} scope="col" data-align={align} aria-sort={column.sortable ? (sorted ?? 'none') : undefined}>
                  {column.sortable && onSortChange ? (
                    <button
                      type="button"
                      className="mac-table-sort"
                      onClick={() => onSortChange({ key: column.key, direction: sorted === 'ascending' ? 'descending' : 'ascending' })}
                    >
                      {column.header}
                      {sorted ? (sorted === 'ascending' ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />) : null}
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr className="mac-table-empty"><td colSpan={columns.length}>{empty ?? 'No items'}</td></tr>
          ) : (
            rows.map((row) => {
              const key = rowKey(row)
              const selected = selectedKey === key
              return (
                <tr
                  key={key}
                  data-key={key}
                  data-selectable={onSelect ? true : undefined}
                  aria-selected={onSelect ? selected : undefined}
                  tabIndex={onSelect ? (selected || (!selectedKey && row === rows[0]) ? 0 : -1) : undefined}
                  onClick={onSelect ? () => onSelect(key) : undefined}
                  onKeyDown={onSelect ? (event) => move(event, key) : undefined}
                >
                  {columns.map((column) => (
                    <td key={column.key} data-align={column.align ?? (column.numeric ? 'end' : 'start')} data-numeric={column.numeric || undefined}>
                      {column.render ? column.render(row) : String((row as Record<string, unknown>)[column.key] ?? '')}
                    </td>
                  ))}
                </tr>
              )
            })
          )}
        </tbody>
      </table>
    </div>
  )
}

// ── Popup button (NSPopUpButton) ────────────────────────────────────────────────────────────────────────

export interface PopupSelectProps {
  /** Shown before the button in grey ("Show:"), also its accessible name. */
  label: string
  /** Hide the visible label (the name stays for screen readers). */
  hideLabel?: boolean
  value: string
  onValueChange: (value: string) => void
  options: readonly { value: string; label: string }[]
  disabled?: boolean
  className?: string
}

/** A compact macOS popup button: a native select (keyboard, screen readers, the system menu) with a double chevron. */
export function PopupSelect({ label, hideLabel, value, onValueChange, options, disabled, className }: PopupSelectProps) {
  const id = React.useId()
  return (
    <span className={cn('mac-popup', className)}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mac-popup-label'}>{label}</label>
      <span className="mac-popup-box">
        <select id={id} value={value} disabled={disabled} onChange={(event) => onValueChange(event.target.value)}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <ChevronsUpDown className="mac-popup-chevrons" aria-hidden />
      </span>
    </span>
  )
}

// ── Segmented control (NSSegmentedControl) ──────────────────────────────────────────────────────────────

export interface SegmentedControlProps {
  /** The group's accessible name. */
  label: string
  value: string
  /** Absent: read-only (shows the value, takes no input). */
  onValueChange?: (value: string) => void
  /** An icon-only segment needs `label` for its name. */
  options: readonly { value: string; label: string; icon?: React.ReactNode; iconOnly?: boolean }[]
  className?: string
}

/** A connected capsule of choices with the current one raised; ← → move the choice. */
export function SegmentedControl({ label, value, onValueChange, options, className }: SegmentedControlProps) {
  const readOnly = !onValueChange
  const step = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (readOnly || (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft')) return
    event.preventDefault()
    const next = options[(index + (event.key === 'ArrowRight' ? 1 : options.length - 1)) % options.length]!
    onValueChange?.(next.value)
    const group = event.currentTarget.parentElement
    ;(group?.querySelector(`[data-value="${CSS.escape(next.value)}"]`) as HTMLElement | null)?.focus()
  }
  return (
    <div role="radiogroup" aria-label={label} aria-readonly={readOnly || undefined} className={cn('mac-segmented', className)}>
      {options.map((option, index) => {
        const checked = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={option.iconOnly ? option.label : undefined}
            title={option.iconOnly ? option.label : undefined}
            data-value={option.value}
            tabIndex={checked ? 0 : -1}
            className="mac-segment"
            onClick={readOnly ? undefined : () => onValueChange?.(option.value)}
            onKeyDown={(event) => step(event, index)}
          >
            {option.icon}
            {option.iconOnly ? null : option.label}
          </button>
        )
      })}
    </div>
  )
}
