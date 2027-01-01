import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Button } from '../../components/forms/button';
import { SidePanel, SidePanelContent, SidePanelTitle } from '../../components/overlay/side-panel';
import { useDialog } from './hooks';

const meta = {
  title: 'Packages/UI Core/Overlay/Dialog service',
} satisfies Meta;
export default meta;
type Story = StoryObj;

function Questions({ prompt = false, alert = false }: { prompt?: boolean; alert?: boolean }) {
  const dialog = useDialog();
  const [answers, setAnswers] = useState<string[]>([]);
  function open() {
    setAnswers([]);
    for (const title of ['First', 'Second']) {
      const options = { title, message: 'Remove a draft?', confirmText: 'Remove', cancelText: 'Cancel' };
      const answer = prompt
        ? dialog.prompt({ ...options, variant: 'destructive', requiredValue: 'DELETE', label: 'Type DELETE' })
        : alert
          ? dialog.alert({ title, message: 'Draft saved.', confirmText: 'OK' })
          : dialog.confirm({ ...options, variant: 'destructive' });
      void answer.then(value => setAnswers(previous => [...previous, String(value)]));
    }
  }
  return (
    <>
      <Button onClick={open}>Ask twice</Button>
      <output>{answers.join(', ')}</output>
    </>
  );
}

export const FocusedChoice: Story = {
  render: () => <Questions />,
  play: async ({ canvasElement }) => {
    const page = within(document.body);
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: 'Ask twice' });
    await userEvent.click(trigger);
    const first = within(await page.findByRole('alertdialog', { name: 'First' }));
    await waitFor(() => expect(first.getByRole('button', { name: 'Cancel' })).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    const second = within(await page.findByRole('alertdialog', { name: 'Second' }));
    await userEvent.click(second.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('false, true'));
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};

export const FreshPrompt: Story = {
  render: () => <Questions prompt />,
  play: async ({ canvasElement }) => {
    const page = within(document.body);
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Ask twice' }));
    const first = within(await page.findByRole('dialog', { name: 'First' }));
    await userEvent.type(first.getByRole('textbox'), 'DELETE');
    await userEvent.click(first.getByRole('button', { name: 'Remove' }));
    const second = within(await page.findByRole('dialog', { name: 'Second' }));
    await expect(second.getByRole('textbox')).toHaveValue('');
    await expect(second.getByRole('button', { name: 'Remove' })).toBeDisabled();
    await userEvent.click(second.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('DELETE, null'));
  },
};

export const OneAlertAtATime: Story = {
  render: () => <Questions alert />,
  play: async ({ canvasElement }) => {
    const page = within(document.body);
    const trigger = within(canvasElement).getByRole('button', { name: 'Ask twice' });
    await userEvent.click(trigger);
    const first = within(await page.findByRole('alertdialog', { name: 'First' }));
    await waitFor(() => expect(first.getByRole('button', { name: 'OK' })).toHaveFocus());
    await userEvent.click(first.getByRole('button', { name: 'OK' }));
    await page.findByRole('alertdialog', { name: 'Second' });
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};

function Editor() {
  const [open, setOpen] = useState(false);
  const { confirm } = useDialog();
  return (
    <>
      <Button onClick={() => setOpen(true)}>Edit</Button>
      <SidePanel open={open} onOpenChange={setOpen}>
        <SidePanelContent>
          <SidePanelTitle>Editor</SidePanelTitle>
          <Button onClick={() => void confirm({
            title: 'Discard changes?', message: 'Choose an action.', variant: 'destructive',
            preventClose: true, confirmText: 'Discard', cancelText: 'Keep editing',
          }).then(discard => { if (discard) setOpen(false); })}>
            Discard
          </Button>
        </SidePanelContent>
      </SidePanel>
    </>
  );
}

export const ExplicitChoiceInPanel: Story = {
  render: () => <Editor />,
  play: async ({ canvasElement }) => {
    const page = within(document.body);
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Edit' }));
    const panel = await page.findByRole('dialog', { name: 'Editor' });
    const trigger = within(panel).getByRole('button', { name: 'Discard' });
    await userEvent.click(trigger);
    const question = await page.findByRole('alertdialog');
    await userEvent.keyboard('{Escape}');
    await expect(question).toBeInTheDocument();
    await userEvent.click(within(question).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(panel).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(panel).not.toBeInTheDocument());
  },
};

function Decision() {
  const { confirm, prompt } = useDialog();
  const [answer, setAnswer] = useState('');
  return (
    <>
      <Button onClick={() => void confirm({
        message: 'Save this draft?', confirmText: 'Save', cancelText: 'Cancel',
      }).then(value => setAnswer(value ? 'Saved' : 'Cancelled'))}>
        Save draft
      </Button>
      <Button onClick={() => void prompt({
        message: 'Choose a name.', label: 'Draft name', preventClose: true, cancelText: 'Keep current name',
      }).then(value => setAnswer(value ?? 'Name unchanged'))}>
        Rename
      </Button>
      <output>{answer}</output>
    </>
  );
}

export const KeyboardChoices: Story = {
  render: () => <Decision />,
  play: async ({ canvasElement }) => {
    const page = within(document.body);
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Save draft' }));
    const confirm = within(await page.findByRole('alertdialog'));
    await waitFor(() => expect(confirm.getByRole('button', { name: 'Save' })).toHaveFocus());
    await userEvent.tab({ shift: true });
    await expect(confirm.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Cancelled'));
    await userEvent.click(canvas.getByRole('button', { name: 'Rename' }));
    const prompt = within(await page.findByRole('dialog'));
    const input = prompt.getByRole('textbox');
    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await expect(input).toHaveFocus();
    await userEvent.click(prompt.getByRole('button', { name: 'Keep current name' }));
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Name unchanged'));
  },
};
