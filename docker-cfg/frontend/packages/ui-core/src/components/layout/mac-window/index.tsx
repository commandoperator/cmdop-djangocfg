"use client"

import * as React from 'react'
import { ChevronDown, Search } from 'lucide-react'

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

/** A column whose head (a `WindowToolbar`, filters) stays put while its `PaneScroll` body scrolls. */
export const Pane = React.forwardRef<HTMLElement, PaneProps>(({ as: Tag = 'section', narrow, className, ...props }, ref) => (
  <Tag ref={ref as React.Ref<HTMLDivElement>} data-narrow={narrow} className={cn('mac-pane', className)} {...props} />
))
Pane.displayName = 'Pane'

/** The scrolling body of a `Pane`. It takes focus, so text-only content scrolls with the arrow keys. */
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
  narrow?: 'show' | 'hide'
  children: React.ReactNode
}

/** Mail's sidebar: small grey group headings, accent-tinted symbols, grey counts, one neutral selection. */
export function SourceList({ label, header, footer, narrow, className, children, ...props }: SourceListProps) {
  return (
    <nav aria-label={label} data-narrow={narrow} className={cn('mac-source', className)} {...props}>
      {header ? <div className="mac-source-header">{header}</div> : null}
      <div className="mac-source-body">{children}</div>
      {footer ? <ul className="mac-source-footer">{footer}</ul> : null}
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

/** The list of `MessageRow`s, with inset hairlines between rows. */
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
}

export function MessageRow({ title, meta, subject, preview, unread, current, onSelect, unreadLabel = 'unread' }: MessageRowProps) {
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
        {meta ? <span className="mac-message-meta">{meta}</span> : null}
        {subject ? <span className="mac-message-subject">{subject}</span> : null}
        {preview ? <span className="mac-message-preview">{preview}</span> : null}
      </button>
    </li>
  )
}

// ── Form (Contacts) ─────────────────────────────────────────────────────────────────────────────────────

/** A record as macOS Contacts shows it: grey right-aligned labels in a column, values beside them. */
export function MacForm({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('mac-form', className)} {...props}>{children}</div>
}

/** A group of rows; a hairline separates it from the one before. */
export function MacFormSection({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="mac-form-section" role="group" aria-label={title}>
      {title ? <p className="mac-form-section-title">{title}</p> : null}
      {children}
    </div>
  )
}

/** One row: the label, and the value (text, a link, or a field; give a field `aria-label` or an `id` + `htmlFor`). */
export function MacFormRow({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <>
      {htmlFor ? <label className="mac-form-label" htmlFor={htmlFor}>{label}</label> : <span className="mac-form-label">{label}</span>}
      <div className="mac-form-value">{children}</div>
    </>
  )
}

// ── Compose (Mail) ──────────────────────────────────────────────────────────────────────────────────────

/** Mail's compose sheet: header fields, a format bar, the body. Put a `WindowToolbar` with a `RoundButton tone="primary"` (Send) above. */
export function ComposeFields({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('mac-compose', className)} {...props}>{children}</div>
}

/** One header row (To, Cc, Subject, From): the grey label inline, the value after it, a full-width hairline below. */
export function ComposeField({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="mac-compose-field">
      {htmlFor ? <label className="mac-compose-label" htmlFor={htmlFor}>{label}:</label> : <span className="mac-compose-label">{label}:</span>}
      <div className="mac-compose-value">{children}</div>
    </div>
  )
}

/** The format bar row. An editor's own toolbar placed inside loses its frame and fill (e.g. the widget-editor toolbar). */
export function FormatBar({ label = 'Format', className, children }: { label?: string; className?: string; children: React.ReactNode }) {
  return <div role="group" aria-label={label} className={cn('mac-format-bar', className)}>{children}</div>
}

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
