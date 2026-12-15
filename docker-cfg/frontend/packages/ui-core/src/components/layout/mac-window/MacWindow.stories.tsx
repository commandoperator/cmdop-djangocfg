import type { Meta, StoryObj } from '@storybook/react-vite';
import * as React from 'react';
import {
  Archive, Flag, Forward, Inbox, LayoutGrid, Reply, ReplyAll, Rows3, Send, Settings, SquarePen, Star, Trash2, Users,
} from 'lucide-react';

import {
  Capsule, CapsuleButton, MacForm, MacFormRow, MacFormSection, NoSelection, RoundButton, SourceItem, SourceList, SourceSection, ToolbarSearch, ToolbarSpacer, ToolbarTitle, WindowToolbar, MacTable, PopupSelect, SegmentedControl, type MacTableSort,
} from '@djangocfg/ui-core/components';

const meta = {
  title: 'Packages/UI Core/Layout/macOS window',
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen', a11y: { test: 'error' } },
  globals: { preset: 'macos' },
} satisfies Meta;

export default meta;

type Story = StoryObj;

const RECORD = { from: 'Marco Rossi', subject: 'Contract draft', date: 'Yesterday', phone: '+1 555 0100', stage: 'Negotiation' };

/**
 * A window from the kit's controls: a source list beside a toolbar and a Contacts-style form. The columns are the
 * host's own (here a plain grid; in a framework app `PanelLayoutProvider`): the kit draws the parts, not the layout.
 */
function Window({ empty = false }: { empty?: boolean }) {
  const [box, setBox] = React.useState('inbox');
  const [query, setQuery] = React.useState('');
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '220px minmax(0, 1fr)', minHeight: 520 }}>
      <SourceList label="Mailboxes" header="Mail" footer={<SourceItem icon={<Settings />} label="Settings" onSelect={() => {}} />}>
        <SourceSection title="Favorites" collapsible>
          <SourceItem icon={<Inbox />} label="Inbox" count={2} current={box === 'inbox'} onSelect={() => setBox('inbox')} />
          <SourceItem icon={<Send />} label="Sent" current={box === 'sent'} onSelect={() => setBox('sent')} />
          <SourceItem icon={<Flag />} label="Flagged" count={2} current={box === 'flagged'} onSelect={() => setBox('flagged')} />
        </SourceSection>
        <SourceSection title="Smart Mailboxes" collapsible>
          <SourceItem icon={<Star />} label="Needs reply" count={3} current={box === 'reply'} onSelect={() => setBox('reply')} />
          <SourceItem icon={<Users />} label="Clients" current={box === 'clients'} onSelect={() => setBox('clients')} />
        </SourceSection>
      </SourceList>
      <main aria-label="Record" style={{ minWidth: 0, borderLeft: '1px solid var(--border)' }}>
        <WindowToolbar label="Record">
          <RoundButton icon={<SquarePen />} label="New" />
          <Capsule label="Reply">
            <CapsuleButton icon={<Reply />} label="Reply" />
            <CapsuleButton icon={<ReplyAll />} label="Reply all" />
            <CapsuleButton icon={<Forward />} label="Forward" />
          </Capsule>
          <Capsule label="Move">
            <CapsuleButton icon={<Archive />} label="Archive" />
            <CapsuleButton icon={<Trash2 />} label="Delete" />
          </Capsule>
          <ToolbarSpacer />
          <ToolbarSearch placeholder="Search" value={query} onValueChange={setQuery} />
        </WindowToolbar>
        {empty ? (
          <div style={{ height: 360 }}><NoSelection>No Record Selected</NoSelection></div>
        ) : (
          <MacForm aria-label="Record">
            <MacFormSection as="dl">
              <MacFormRow label="From">{RECORD.from}</MacFormRow>
              <MacFormRow label="Subject">{RECORD.subject}</MacFormRow>
              <MacFormRow label="Date">{RECORD.date}</MacFormRow>
            </MacFormSection>
            <MacFormSection title="Contact" as="dl">
              <MacFormRow label="Phone">{RECORD.phone}</MacFormRow>
              <MacFormRow label="Stage">{RECORD.stage}</MacFormRow>
            </MacFormSection>
          </MacForm>
        )}
      </main>
    </div>
  );
}

/** The controls at desktop width: source list, toolbar with capsules and search, a Contacts-style form. */
export const Desktop: Story = { render: () => <Window /> };

export const DesktopDark: Story = { render: () => <Window />, globals: { theme: 'dark' } };

export const DesktopLight: Story = { render: () => <Window />, globals: { theme: 'light' } };

/** The empty reader. */
export const NoRecordSelected: Story = { render: () => <Window empty /> };

/** A toolbar with a title and a search on a phone: the search wraps to its own line and the toolbar grows. */
export const PhoneToolbar: Story = {
  render: () => (
    <WindowToolbar label="Clients">
      <ToolbarTitle title="Clients" subtitle="128 people" />
      <ToolbarSpacer />
      <ToolbarSearch placeholder="Search clients" />
    </WindowToolbar>
  ),
  globals: { viewport: { value: 'iphone14', isRotated: false } },
};

export const PhoneToolbarDark: Story = { ...PhoneToolbar, globals: { ...PhoneToolbar.globals, theme: 'dark' } };

type Member = { id: string; name: string; email: string; role: string; deals: number };
const MEMBERS: Member[] = [
  { id: 'u1', name: 'Anna Petrova', email: 'anna@example.com', role: 'Owner', deals: 42 },
  { id: 'u2', name: 'Marco Rossi', email: 'marco@example.com', role: 'Agent', deals: 17 },
  { id: 'u3', name: 'Lena Kim', email: 'lena@example.com', role: 'Agent', deals: 8 },
  { id: 'u4', name: 'Tom Baker', email: 'tom@example.com', role: 'Viewer', deals: 0 },
];

function TeamTable({ striped = true }: { striped?: boolean }) {
  const [sort, setSort] = React.useState<MacTableSort>({ key: 'name', direction: 'ascending' });
  const [selected, setSelected] = React.useState<string | null>('u2');
  const [show, setShow] = React.useState('all');
  const [view, setView] = React.useState('list');
  const rows = [...MEMBERS]
    .filter((member) => show === 'all' || member.role.toLowerCase() === show)
    .sort((a, b) => {
      const key = sort.key as keyof Member;
      const order = a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0;
      return sort.direction === 'ascending' ? order : -order;
    });
  return (
    <section aria-label="Team" style={{ display: 'flex', flexDirection: 'column', height: 420 }}>
      <WindowToolbar label="Team members">
        <ToolbarTitle title="Team" subtitle={`${rows.length} members`} />
        <ToolbarSpacer />
        <PopupSelect
          label="Show:"
          value={show}
          onValueChange={setShow}
          options={[{ value: 'all', label: 'All' }, { value: 'agent', label: 'Agents' }, { value: 'viewer', label: 'Viewers' }]}
        />
        <SegmentedControl
          label="View"
          value={view}
          onValueChange={setView}
          options={[
            { value: 'list', label: 'List', icon: <Rows3 />, iconOnly: true },
            { value: 'grid', label: 'Grid', icon: <LayoutGrid />, iconOnly: true },
          ]}
        />
      </WindowToolbar>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        <MacTable
          label="Team members"
          rowKey={(member) => member.id}
          rows={rows}
          sort={sort}
          onSortChange={setSort}
          selectedKey={selected}
          onSelect={setSelected}
          striped={striped}
          empty="No members"
          columns={[
            { key: 'name', header: 'Name', sortable: true, width: '30%' },
            { key: 'email', header: 'Email', sortable: true },
            { key: 'role', header: 'Role', sortable: true, width: '7rem' },
            { key: 'deals', header: 'Deals', numeric: true, sortable: true, width: '5rem' },
          ]}
        />
      </div>
    </section>
  );
}

/** A Finder-style table: sortable headers, stripes, tabular numbers, solid selection (↑ ↓ to move). A popup button and a segmented control in the head. */
export const Table: Story = { render: () => <TeamTable /> };

export const TableDark: Story = { render: () => <TeamTable />, globals: { theme: 'dark' } };

export const TablePhone: Story = {
  render: () => <TeamTable striped={false} />,
  globals: { viewport: { value: 'iphone14', isRotated: false } },
};

/** The controls alone: an interactive and a read-only segmented control, a popup button. */
function ControlsDemo() {
    const [period, setPeriod] = React.useState('week');
    const [stage, setStage] = React.useState('lead');
    return (
      <div style={{ display: 'grid', gap: 16, padding: 24, justifyItems: 'start' }}>
        <SegmentedControl
          label="Period"
          value={period}
          onValueChange={setPeriod}
          options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]}
        />
        <SegmentedControl label="Plan (read-only)" value="pro" options={[{ value: 'free', label: 'Free' }, { value: 'pro', label: 'Pro' }]} />
        <PopupSelect
          label="Stage:"
          value={stage}
          onValueChange={setStage}
          options={[{ value: 'lead', label: 'Lead' }, { value: 'deal', label: 'Deal' }, { value: 'won', label: 'Won' }]}
        />
      </div>
    );
}

export const Controls: Story = { render: () => <ControlsDemo /> };

/** A read-only record as a description list (`MacForm as="dl"`): each label is paired with its value for screen readers. */
export const ReadOnlyForm: Story = {
  render: () => (
    <MacForm as="dl" aria-label="Lead" style={{ maxWidth: 640 }}>
      <MacFormRow label="Email">marco@example.com</MacFormRow>
      <MacFormRow label="Stage">Negotiation</MacFormRow>
    </MacForm>
  ),
}

/** The sidebar's footer: the same inset as the list's items. `footerDivider={false}` drops the band above it, as Mail does. */
export const SidebarFooter: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: 24, height: 360 }}>
      {[true, false].map((divider) => (
        <div key={String(divider)} style={{ width: 240, display: 'flex', border: '1px solid var(--border)' }}>
          <SourceList
            label={divider ? 'With divider' : 'Without divider'}
            header={divider ? 'With divider' : 'Without divider'}
            footerDivider={divider}
            footer={<SourceItem icon={<Settings />} label="Settings" onSelect={() => {}} />}
            style={{ flex: 1 }}
          >
            <SourceSection title="Favorites">
              <SourceItem icon={<Inbox />} label="Inbox" count={2} current onSelect={() => {}} />
              <SourceItem icon={<Send />} label="Sent" onSelect={() => {}} />
            </SourceSection>
          </SourceList>
        </div>
      ))}
    </div>
  ),
}

/** Link items: every place is an `<a href>` with `aria-current="page"`; a plain click goes to the app's router, a modifier click opens a tab. */
export const SidebarLinks: Story = {
  render: function SidebarLinksDemo() {
    const [path, setPath] = React.useState('/inbox');
    const go = (href: string) => (event: React.MouseEvent<HTMLAnchorElement | HTMLButtonElement>) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      setPath(href);
    };
    return (
      <div style={{ width: 240, height: 320, display: 'flex' }}>
        <SourceList label="Workspace" header="Workspace" style={{ flex: 1 }}>
          <SourceSection title="Mail">
            <SourceItem icon={<Inbox />} label="Inbox" href="/inbox" current={path === '/inbox'} onSelect={go('/inbox')} />
            <SourceItem icon={<Send />} label="Sent" href="/sent" current={path === '/sent'} onSelect={go('/sent')} />
          </SourceSection>
        </SourceList>
      </div>
    );
  },
};
