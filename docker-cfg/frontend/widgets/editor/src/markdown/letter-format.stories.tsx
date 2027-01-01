import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import letterCases from './letter-cases.json';
import { MarkdownEditor, type MarkdownEditorHandle } from './MarkdownEditor';

/**
 * `format="letter"`: only what a mail program shows. The server turns what is written here into HTML and plain text with
 * `django_email.letters.letter_from_markdown`.
 */
const meta = {
  title: 'Widgets/Editor/Letter',
  component: MarkdownEditor,
  tags: ['contract'],
  args: { value: '', onChange: () => {} },
  parameters: { a11y: { test: 'error' } },
} satisfies Meta<typeof MarkdownEditor>;
export default meta;
type Story = StoryObj<typeof meta>;

function Letter({ start = '', edit = false }: { start?: string; edit?: boolean }) {
  const [value, setValue] = useState(start);
  return (
    <div className="w-full max-w-[560px] space-y-2">
      <MarkdownEditor format="letter" label="Reply" value={value} onChange={setValue} autoFocus={edit} />
      <output aria-label="Markdown" className="block whitespace-pre-wrap text-xs">{value}</output>
    </div>
  );
}

const box = async (root: HTMLElement) => {
  const page = within(root);
  await waitFor(() => expect(page.getByRole('textbox', { name: 'Reply' })).toBeVisible(), { timeout: 5000 });
  return { page, field: page.getByRole('textbox', { name: 'Reply' }), markdown: () => page.getByRole('status', { name: 'Markdown' }).textContent ?? '' };
};

export const Written: Story = {
  render: () => <Letter start={'Dear Ana,\nthe house is **free** in *May*:\n\n- three rooms\n- a garden\n\n> Is it free in May?\n\nSee [the plan](https://example.com/plan).'} />,
  play: async ({ canvasElement }) => {
    const { page, field } = await box(canvasElement);
    await expect(within(field).getAllByRole('listitem')).toHaveLength(2);
    await expect(within(field).getByRole('link', { name: 'the plan' })).toHaveAttribute('href', 'https://example.com/plan');
    // The bar offers what a letter may hold and nothing else.
    await expect(page.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(['Bold', 'Italic', 'Bullet list', 'Ordered list', 'Quote']);
  },
};

/** A heading, a code block or a line is no letter: typed, by shortcut or pasted, the words stay and the look goes. */
export const NothingMore: Story = {
  render: () => <Letter edit />,
  play: async ({ canvasElement }) => {
    const { field, markdown } = await box(canvasElement);
    await userEvent.click(field);
    await userEvent.type(field, '# no heading');
    await waitFor(() => expect(markdown()).toContain('no heading'));
    await expect(field.querySelector('h1,h2,h3,pre,code,hr')).toBeNull();

    const clipboard = new DataTransfer();
    clipboard.setData('text/html', '<h1>Offer</h1><p>It is <b>free</b> <s>now</s></p><pre>x</pre><p><a href="javascript:alert(1)">bad</a> <a href="https://a.example/x">good</a></p><img src="https://a.example/p.png">');
    clipboard.setData('text/plain', 'Offer');
    field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true }));
    await waitFor(() => expect(markdown()).toContain('It is **free** now'));
    await expect(field.querySelector('h1,h2,h3,pre,code,hr,s,u,img')).toBeNull();
    await expect(within(field).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['https://a.example/x']);
  },
};

function Cases() {
  return (
    <ul className="space-y-4">
      {letterCases.cases.map((one) => (
        <li key={one.name}><Rewritten name={one.name} markdown={one.markdown} /></li>
      ))}
    </ul>
  );
}

/** Opens a text, adds a word at its end and shows what the editor makes of the whole. */
function Rewritten({ name, markdown }: { name: string; markdown: string }) {
  const [written, setWritten] = useState('');
  return (
    <>
      <MarkdownEditor
        format="letter"
        label={name}
        showToolbar={false}
        value={markdown}
        onChange={setWritten}
        ref={(handle) => {
          const editor = handle?.getEditor();
          if (!editor || written) return;
          queueMicrotask(() => editor.isDestroyed || editor.commands.insertContentAt(editor.state.doc.content.size, { type: 'paragraph', content: [{ type: 'text', text: 'END' }] }));
        }}
      />
      <output aria-label={`${name}: written`} hidden>{written}</output>
    </>
  );
}

/** The same list as the server's tests read (`letter_cases.json`): what is opened here loses no word on the way back. */
export const TheCommonCases: Story = {
  render: () => <Cases />,
  play: async ({ canvasElement }) => {
    const outputs = () => Array.from(canvasElement.querySelectorAll('output'), (output) => output.textContent ?? '');
    await waitFor(() => expect(outputs().every((text) => text.includes('END'))).toBe(true), { timeout: 5000 });
    const lines = (text: string) => text.split('\n').filter((line) => line.trim());
    const got = outputs().map((text) => lines(text.slice(0, text.indexOf('END'))));
    await expect(got).toEqual(letterCases.cases.map((one) => lines(one.editor ?? one.markdown)));
  },
};

const reported = fn();
const AS_WRITTEN = '* one\n* two\n\n[MISSING: price] at https://example.com/plan';

/** Opening is no edit: the editor's own spelling is not reported until somebody changes something, then the whole, in its spelling. */
export const OpenedIsNotChanged: Story = {
  parameters: { externalImagesAllowed: true }, // the chip of an address shows its site's icon
  render: () => (
    <>
      <MarkdownEditor format="letter" label="Reply" value={AS_WRITTEN} onChange={reported} />
      <MarkdownEditor label="With chips" value={AS_WRITTEN} onChange={reported} />
      <MarkdownEditor label="Without chips" value={AS_WRITTEN} onChange={reported} filePathChips={false} urlChips={false} />
    </>
  ),
  // Before it is drawn: the false report comes with the first draw, and a play that clears first would never see it.
  beforeEach: () => {
    reported.mockClear();
  },
  play: async ({ canvasElement }) => {
    const field = await within(canvasElement).findByRole('textbox', { name: 'Reply' }, { timeout: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(reported).not.toHaveBeenCalled();
    await userEvent.click(field);
    await expect(reported).not.toHaveBeenCalled();
    await userEvent.type(field, '!');
    await waitFor(() => expect(reported).toHaveBeenCalled());
    await expect(reported.mock.lastCall?.[0]).toMatch(/^- one\n- two\n\n\\\[MISSING: price\\\]/);
  },
};

// Commit the second of three edits first, as a busy parent can do between keystrokes.
function DelayedLetter() {
  const editorRef = useRef<MarkdownEditorHandle>(null);
  const [value, setValue] = useState('');
  const held = useRef<string[] | null>(null);
  const typeAhead = () => {
    const editor = editorRef.current?.getEditor();
    if (!editor) return;
    const edits: string[] = [];
    held.current = edits;
    for (const text of '# n') editor.commands.insertContent({ type: 'text', text });
    held.current = null;
    setValue(edits[1] ?? '');
  };
  return (
    <>
      <MarkdownEditor
        ref={editorRef}
        format="letter"
        label="Reply"
        value={value}
        onChange={(next) => {
          if (held.current) held.current.push(next);
          else setValue(next);
        }}
      />
      <button type="button" onClick={typeAhead}>Type ahead</button>
      <button type="button" onClick={() => setValue('Replacement')}>Replace letter</button>
      <output aria-label="Markdown">{value}</output>
    </>
  );
}

export const DelayedUpdate: Story = {
  render: () => <DelayedLetter />,
  play: async ({ canvasElement }) => {
    const { page, field, markdown } = await box(canvasElement);
    await userEvent.click(page.getByRole('button', { name: 'Type ahead' }));
    await waitFor(() => expect(markdown()).toBe('# '));
    await expect(field).toHaveTextContent('# n');
    await userEvent.type(field, 'o heading');
    await waitFor(() => expect(markdown()).toBe('# no heading'));
    await userEvent.click(page.getByRole('button', { name: 'Replace letter' }));
    await waitFor(() => expect(field).toHaveTextContent('Replacement'));
  },
};
