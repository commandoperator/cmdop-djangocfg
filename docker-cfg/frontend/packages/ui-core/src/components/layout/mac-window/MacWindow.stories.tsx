import type { Meta, StoryObj } from '@storybook/react-vite';
import * as React from 'react';
import {
  LayoutGrid, Paperclip, Rows3, Settings,
  Archive, ArrowUp, Bold, Filter, Flag, Forward, Inbox, Italic, List, MoreHorizontal, Reply, ReplyAll, Send,
  SquarePen, Star, Trash2, Underline, Users,
} from 'lucide-react';

import {
  Capsule, CapsuleButton, ComposeBody, ComposeField, ComposeFields, FormatBar, MacForm, MacFormRow, MacFormSection,
  MessageList, MessageRow, NoSelection, Pane, PaneScroll, RoundButton, SourceItem, SourceList, SourceSection,
  SplitView, ToolbarSearch, ToolbarSpacer, ToolbarTitle, WindowToolbar,
  MacTable, PopupSelect, SegmentedControl, type MacTableSort,
} from '@djangocfg/ui-core/components';

const meta = {
  title: 'Packages/UI Core/Layout/macOS window',
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen', a11y: { test: 'error' } },
  globals: { preset: 'macos' },
} satisfies Meta;

export default meta;

type Story = StoryObj;

const MESSAGES = [
  { id: 'm1', from: 'Anna Petrova', date: '9:41', subject: 'Viewing on Thursday', preview: 'Thanks for the list. Could we see the two-bedroom first, and then the one near the park if there is time left?', unread: true },
  { id: 'm2', from: 'Marco Rossi', date: 'Yesterday', subject: 'Contract draft', preview: 'Attached is the draft with the changes we discussed. The deposit clause is now in section four.', unread: true },
  { id: 'm3', from: 'Lena Kim', date: 'Monday', subject: 'Re: Keys', preview: 'Picked them up, all good. I will leave the spare set with the concierge on Friday.', unread: false },
  { id: 'm4', from: 'Tom Baker', date: '12/11', subject: 'Price question', preview: 'Is the listed price negotiable for a twelve-month lease paid quarterly?', unread: false },
];

function MailWindow({ composing = false }: { composing?: boolean }) {
  const [box, setBox] = React.useState('inbox');
  const [selected, setSelected] = React.useState<string | null>('m2');
  const [query, setQuery] = React.useState('');
  const message = MESSAGES.find((item) => item.id === selected);
  const unread = MESSAGES.filter((item) => item.unread).length;
  return (
    <SplitView columns="220px 340px minmax(0, 1fr)" aria-label="Mail">
      <SourceList label="Mailboxes" narrow="hide" header="Mail" footer={<SourceItem icon={<Settings />} label="Settings" onSelect={() => {}} />}>
        <SourceSection title="Favorites" collapsible>
          <SourceItem icon={<Inbox />} label="Inbox" count={unread} current={box === 'inbox'} onSelect={() => setBox('inbox')} />
          <SourceItem icon={<Send />} label="Sent" current={box === 'sent'} onSelect={() => setBox('sent')} />
          <SourceItem icon={<Flag />} label="Flagged" count={2} current={box === 'flagged'} onSelect={() => setBox('flagged')} />
        </SourceSection>
        <SourceSection title="Smart Mailboxes" collapsible>
          <SourceItem icon={<Star />} label="Needs reply" count={3} current={box === 'reply'} onSelect={() => setBox('reply')} />
          <SourceItem icon={<Users />} label="Clients" current={box === 'clients'} onSelect={() => setBox('clients')} />
        </SourceSection>
      </SourceList>

      <Pane aria-label="Messages" narrow={selected ? 'hide' : 'show'}>
        <WindowToolbar label="Message list">
          <ToolbarTitle title="Inbox" subtitle={`${MESSAGES.length} messages, ${unread} unread`} />
          <ToolbarSpacer />
          <Capsule label="List">
            <CapsuleButton icon={<Filter />} label="Filter" aria-pressed={false} />
            <CapsuleButton icon={<MoreHorizontal />} label="More" />
          </Capsule>
        </WindowToolbar>
        <PaneScroll aria-label="Message list">
          <MessageList label="Inbox">
            {MESSAGES.map((item) => (
              <MessageRow
                key={item.id}
                title={item.from}
                meta={item.date}
                subject={item.subject}
                preview={item.preview}
                unread={item.unread}
                current={item.id === selected}
                onSelect={() => setSelected(item.id)}
                accessory={item.id === 'm2' ? <Paperclip aria-label="Attachment" style={{ width: 12, height: 12 }} /> : undefined}
                footer={item.id === 'm1' ? <span>Needs reply</span> : item.id === 'm2' ? <span>Draft ready</span> : undefined}
              />
            ))}
          </MessageList>
        </PaneScroll>
      </Pane>

      <Pane as="main" aria-label="Message">
        <WindowToolbar label="Message">
          <RoundButton icon={<SquarePen />} label="New message" />
          <Capsule label="Reply">
            <CapsuleButton icon={<Reply />} label="Reply" />
            <CapsuleButton icon={<ReplyAll />} label="Reply all" />
            <CapsuleButton icon={<Forward />} label="Forward" />
          </Capsule>
          <Capsule label="Move">
            <CapsuleButton icon={<Archive />} label="Archive" />
            <CapsuleButton icon={<Trash2 />} label="Delete" />
          </Capsule>
          <Capsule label="Flag">
            <CapsuleButton icon={<Flag />} label="Flag" />
          </Capsule>
          <ToolbarSpacer />
          <ToolbarSearch placeholder="Search" value={query} onValueChange={setQuery} />
        </WindowToolbar>
        <PaneScroll aria-label="Message body">
          {composing ? (
            <ComposeFields>
              <ComposeField label="To" htmlFor="compose-to"><input id="compose-to" defaultValue="Marco Rossi" /></ComposeField>
              <ComposeField label="Cc" htmlFor="compose-cc"><input id="compose-cc" /></ComposeField>
              <ComposeField label="Subject" htmlFor="compose-subject"><input id="compose-subject" defaultValue="Re: Contract draft" /></ComposeField>
              <FormatBar>
                <CapsuleButton icon={<Bold />} label="Bold" />
                <CapsuleButton icon={<Italic />} label="Italic" />
                <CapsuleButton icon={<Underline />} label="Underline" />
                <CapsuleButton icon={<List />} label="Bulleted list" />
              </FormatBar>
              <ComposeBody>
                <p>Thanks, Marco. The deposit clause works for us.</p>
              </ComposeBody>
            </ComposeFields>
          ) : message ? (
            <>
              <MacForm aria-label="Sender">
                <MacFormSection as="dl">
                  <MacFormRow label="From">{message.from}</MacFormRow>
                  <MacFormRow label="Subject">{message.subject}</MacFormRow>
                  <MacFormRow label="Date">{message.date}</MacFormRow>
                </MacFormSection>
                <MacFormSection title="Contact" as="dl">
                  <MacFormRow label="Phone">+1 555 0100</MacFormRow>
                  <MacFormRow label="Stage">Negotiation</MacFormRow>
                </MacFormSection>
              </MacForm>
              <div style={{ padding: '0 20px 24px', maxWidth: '68ch' }}>
                <p>{message.preview}</p>
              </div>
            </>
          ) : (
            <NoSelection>No Message Selected</NoSelection>
          )}
        </PaneScroll>
      </Pane>
    </SplitView>
  );
}

function ComposeToolbarDemo() {
  return (
    <WindowToolbar label="New message">
      <ToolbarTitle title="New Message" as="h2" />
      <ToolbarSpacer />
      <RoundButton icon={<ArrowUp />} label="Send" tone="primary" />
    </WindowToolbar>
  );
}

/** Mail at desktop width: source list, message list with a selected row, the record as a Contacts-style form. */
export const Desktop: Story = { render: () => <MailWindow /> };

export const DesktopDark: Story = { render: () => <MailWindow />, globals: { theme: 'dark' } };

export const DesktopLight: Story = { render: () => <MailWindow />, globals: { theme: 'light' } };

/** Compose: header rows with hairlines, a format bar, the body; Send is the round primary button. */
export const Compose: Story = {
  render: () => (
    <div>
      <ComposeToolbarDemo />
      <MailWindow composing />
    </div>
  ),
};

/** The empty reader. */
export const NoMessageSelected: Story = {
  render: () => (
    <div style={{ height: 320 }}>
      <NoSelection>No Message Selected</NoSelection>
    </div>
  ),
};

/** A phone: the same window reflowed to one column; the sidebar steps aside, the selected message shows. */
export const Phone: Story = {
  render: () => <MailWindow />,
  globals: { viewport: { value: 'iphone14', isRotated: false } },
};

export const PhoneDark: Story = {
  render: () => <MailWindow />,
  globals: { viewport: { value: 'iphone14', isRotated: false }, theme: 'dark' },
};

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
    <Pane aria-label="Team" style={{ height: 420 }}>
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
      <PaneScroll aria-label="Team members list">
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
      </PaneScroll>
    </Pane>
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

/** A read-only envelope as a description list (`ComposeFields as="dl"`): each label is paired with its value for screen readers. */
export const ReadOnlyEnvelope: Story = {
  render: () => (
    <Pane aria-label="Review" style={{ maxWidth: 640 }}>
      <ComposeFields as="dl" aria-label="Envelope">
        <ComposeField label="From">Anna Petrova</ComposeField>
        <ComposeField label="To">Marco Rossi</ComposeField>
        <ComposeField label="Subject">Contract draft</ComposeField>
      </ComposeFields>
      <MacForm as="dl" aria-label="Lead">
        <MacFormRow label="Email">marco@example.com</MacFormRow>
        <MacFormRow label="Stage">Negotiation</MacFormRow>
      </MacForm>
    </Pane>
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

/** A phone list whose toolbar carries a title and a search: the search wraps to its own line and the toolbar grows, never covering the rows. */
export const PhoneToolbarSearch: Story = {
  render: () => (
    <SplitView columns="1fr" aria-label="Clients">
      <Pane aria-label="Clients">
        <WindowToolbar label="Clients">
          <ToolbarTitle title="Clients" subtitle="128 people" />
          <ToolbarSpacer />
          <ToolbarSearch placeholder="Search clients" />
        </WindowToolbar>
        <PaneScroll aria-label="Client list">
          <MessageList label="Clients">
            {MESSAGES.map((item) => (
              <MessageRow key={item.id} title={item.from} meta={item.date} subject={item.subject} preview={item.preview} onSelect={() => {}} />
            ))}
          </MessageList>
        </PaneScroll>
      </Pane>
    </SplitView>
  ),
  globals: { viewport: { value: 'iphone14', isRotated: false } },
};
