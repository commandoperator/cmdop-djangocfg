import type { Meta, StoryObj } from '@storybook/react-vite';
import * as React from 'react';
import {
  Archive, ArrowUp, Bold, Filter, Flag, Forward, Inbox, Italic, List, MoreHorizontal, Reply, ReplyAll, Send,
  SquarePen, Star, Trash2, Underline, Users,
} from 'lucide-react';

import {
  Capsule, CapsuleButton, ComposeBody, ComposeField, ComposeFields, FormatBar, MacForm, MacFormRow, MacFormSection,
  MessageList, MessageRow, NoSelection, Pane, PaneScroll, RoundButton, SourceItem, SourceList, SourceSection,
  SplitView, ToolbarSearch, ToolbarSpacer, ToolbarTitle, WindowToolbar,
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
      <SourceList label="Mailboxes" narrow="hide" header="Mail">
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
                <MacFormSection>
                  <MacFormRow label="From">{message.from}</MacFormRow>
                  <MacFormRow label="Subject">{message.subject}</MacFormRow>
                  <MacFormRow label="Date">{message.date}</MacFormRow>
                </MacFormSection>
                <MacFormSection title="Contact">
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
