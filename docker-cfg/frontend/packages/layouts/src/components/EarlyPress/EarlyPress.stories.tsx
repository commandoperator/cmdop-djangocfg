import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ReactNode } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import { RadioGroup, RadioGroupItem } from '@djangocfg/ui-core/components';

import { AWAKE, EARLY_PRESS_OPEN, EARLY_PRESS_SCRIPT, EARLY_PRESS_SEND, HELD } from './hold';

/**
 * The server's page is typed into and pressed before React comes, as on a slow phone. React is started by the test, late.
 */
const sent = fn();

function Form({ send = true, token = true }: { send?: boolean; token?: boolean }) {
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('a');
  const [secret, setSecret] = useState('');
  const [ready, setReady] = useState(token);
  return (
    <form {...(send ? EARLY_PRESS_SEND : {})} onSubmit={(event) => { event.preventDefault(); sent({ name, topic, secret }); }}>
      <label>Name <input value={name} autoComplete="off" onChange={(event) => setName(event.target.value)} /></label>
      <label>Topic <select value={topic} onChange={(event) => setTopic(event.target.value)}><option value="a">A</option><option value="b">B</option></select></label>
      <label>Password <input type="password" value={secret} onChange={(event) => setSecret(event.target.value)} /></label>
      <button type="submit" disabled={!ready && name !== ''}>Send</button>
      <button type="button" onClick={() => setReady(true)}>Token</button>
      <output>{name}</output>
    </form>
  );
}

const meta = { title: 'Layouts/Early press', tags: ['contract'], render: () => <div data-testid="page" /> } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** Draws `ui` as the server does, lets the person act, then starts React. */
async function early(canvasElement: HTMLElement, ui: ReactNode, act: (page: ReturnType<typeof within>) => Promise<void>, then: (page: ReturnType<typeof within>) => Promise<void>) {
  sent.mockClear();
  Reflect.deleteProperty(window, AWAKE);
  new Function(EARLY_PRESS_SCRIPT)();
  const box = within(canvasElement).getByTestId('page');
  const page = within(box);
  box.innerHTML = renderToString(ui);
  await act(page);
  await expect(sent).not.toHaveBeenCalled();
  let root: Root | undefined;
  try {
    root = hydrateRoot(box, ui);
    Object.assign(window, { [AWAKE]: true });
    await then(page);
  } finally {
    root?.unmount();
  }
}
const send = (page: ReturnType<typeof within>) => page.getByRole('button', { name: 'Send' });

/** Two presses, one request, with the words in it. Afterwards the script stands aside. */
export const SentOnce: Story = {
  play: ({ canvasElement }) => early(canvasElement, <Form />, async (page) => {
    await userEvent.type(page.getByLabelText('Name'), 'Ada');
    await userEvent.selectOptions(page.getByLabelText('Topic'), 'b');
    await userEvent.click(send(page));
    await userEvent.click(send(page));
    await expect(document.documentElement).toHaveAttribute(HELD);
    await expect(page.getByLabelText('Name')).toHaveValue('Ada');
  }, async (page) => {
    await waitFor(() => expect(sent).toHaveBeenCalledWith({ name: 'Ada', topic: 'b', secret: '' }));
    await expect(document.documentElement).not.toHaveAttribute(HELD);
    await userEvent.type(page.getByLabelText('Name'), ' L');
    await userEvent.click(send(page));
    await expect(sent).toHaveBeenCalledTimes(2);
    await expect(sent).toHaveBeenLastCalledWith({ name: 'Ada L', topic: 'b', secret: '' });
  }),
};

/** A form that does not say so keeps its words and is not sent; a password is not kept at all. */
export const WordsOnly: Story = {
  play: ({ canvasElement }) => early(canvasElement, <Form send={false} />, async (page) => {
    await userEvent.type(page.getByLabelText('Name'), 'Ada');
    await userEvent.type(page.getByLabelText('Password'), 'pass-phrase');
    await userEvent.click(send(page));
  }, async (page) => {
    await waitFor(() => expect(page.getByRole('status')).toHaveTextContent('Ada'));
    await waitFor(() => expect(document.documentElement).not.toHaveAttribute(HELD));
    await expect(sent).not.toHaveBeenCalled();
    await userEvent.click(send(page));
    await expect(sent).toHaveBeenCalledTimes(1);
    await expect(sent.mock.calls[0]?.[0]).toMatchObject({ name: 'Ada', secret: '' });
  }),
};

/** The button waits for something (a token against robots): the press waits with it. */
export const WaitsForTheButton: Story = {
  play: ({ canvasElement }) => early(canvasElement, <Form token={false} />, async (page) => {
    await userEvent.type(page.getByLabelText('Name'), 'Ada');
    await userEvent.click(send(page));
  }, async (page) => {
    await waitFor(() => expect(send(page)).toBeDisabled());
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(sent).not.toHaveBeenCalled();
    await userEvent.click(page.getByRole('button', { name: 'Token' }));
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
  }),
};

function Guide() {
  const [guide, setGuide] = useState('first');
  return (
    <form {...EARLY_PRESS_SEND} onSubmit={(event) => { event.preventDefault(); sent({ guide }); }}>
      <label>Guide <select onChange={(event) => setGuide(event.target.value)}><option value="first">First</option><option value="second">Second</option></select></label>
      <button type="submit">Send</button>
    </form>
  );
}

/** React may leave the browser's choice in the list and still not know of it: it is told, or the form goes out with the first one. */
export const TheChoiceInAList: Story = {
  play: ({ canvasElement }) => early(canvasElement, <Guide />, async (page) => {
    await userEvent.selectOptions(page.getByLabelText('Guide'), 'second');
    await userEvent.click(send(page));
  }, async () => {
    await waitFor(() => expect(sent).toHaveBeenCalledWith({ guide: 'second' }));
    await expect(sent).toHaveBeenCalledTimes(1);
  }),
};

function Choices({ send = true }: { send?: boolean }) {
  const [plan, setPlan] = useState('small');
  const [pay, setPay] = useState('card');
  const [agreed, setAgreed] = useState(false);
  return (
    <form {...(send ? EARLY_PRESS_SEND : {})} onSubmit={(event) => { event.preventDefault(); sent({ plan, pay, agreed }); }}>
      <RadioGroup value={plan} onValueChange={setPlan} aria-label="Plan">
        {['small', 'middle', 'large'].map((value) => <RadioGroupItem key={value} value={value} aria-label={value} />)}
      </RadioGroup>
      {['card', 'cash'].map((value) => (
        <label key={value}><input type="radio" name="pay" value={value} checked={pay === value} onChange={() => setPay(value)} /> {value}</label>
      ))}
      <button type="button" role="checkbox" aria-checked={agreed} onClick={() => setAgreed(!agreed)}>I agree</button>
      <button type="submit">Send</button>
      <output>{`${plan} ${pay}`}</output>
    </form>
  );
}

/** One choice of several, made with buttons or radio inputs: the last press of each group counts. A tick is left to the person. */
export const OneOfSeveral: Story = {
  play: ({ canvasElement }) => early(canvasElement, <Choices />, async (page) => {
    await userEvent.click(page.getByRole('radio', { name: 'middle' }));
    await userEvent.click(page.getByRole('radio', { name: 'large' }));
    await userEvent.click(page.getByRole('radio', { name: 'cash' }));
    await userEvent.click(page.getByRole('checkbox', { name: 'I agree' }));
    await userEvent.click(send(page));
  }, async () => {
    await waitFor(() => expect(sent).toHaveBeenCalledWith({ plan: 'large', pay: 'cash', agreed: false }));
    await expect(sent).toHaveBeenCalledTimes(1);
  }),
};

/** Without the word on the form the choice is kept as the words are, and the person sends it. */
export const ChoiceWithoutSending: Story = {
  play: ({ canvasElement }) => early(canvasElement, <Choices send={false} />, async (page) => {
    await userEvent.click(page.getByRole('radio', { name: 'middle' }));
    await userEvent.click(page.getByRole('radio', { name: 'cash' }));
  }, async (page) => {
    await waitFor(() => expect(page.getByRole('status')).toHaveTextContent('middle cash'));
    await userEvent.click(page.getByRole('radio', { name: 'small' }));
    await expect(page.getByRole('status')).toHaveTextContent('small cash');
    await expect(sent).not.toHaveBeenCalled();
  }),
};

const opened = fn();

function Openers() {
  const [open, setOpen] = useState('');
  const toggle = (name: string) => () => { opened(name); setOpen((now) => (now === name ? '' : name)); };
  return (
    <>
      <button type="button" {...EARLY_PRESS_OPEN} aria-expanded={open === 'enquiry'} onClick={toggle('enquiry')}>Enquire</button>
      <button type="button" {...EARLY_PRESS_OPEN} aria-expanded={open === 'plan'} onClick={toggle('plan')}>Plan</button>
      <button type="button" onClick={toggle('buy')}>Buy</button>
      <output>{open}</output>
    </>
  );
}
const later = () => new Promise((resolve) => setTimeout(resolve, 300));

/** A form in a dialog: the button that opens it is pressed for the person, once, and the last of two counts. */
export const OpensLater: Story = {
  play: async ({ canvasElement }) => {
    opened.mockClear();
    await early(canvasElement, <Openers />, async (page) => {
      await userEvent.click(page.getByRole('button', { name: 'Plan' }));
      await userEvent.click(page.getByRole('button', { name: 'Enquire' }));
      await userEvent.click(page.getByRole('button', { name: 'Enquire' }));
      await expect(page.getByRole('button', { name: 'Enquire' }).getAnimations()).toHaveLength(1);
      await expect(page.getByRole('button', { name: 'Plan' }).getAnimations()).toHaveLength(0);
    }, async (page) => {
      await waitFor(() => expect(page.getByRole('status')).toHaveTextContent('enquiry'));
      await later();
      await expect(opened.mock.calls).toEqual([['enquiry']]);
      await expect(page.getByRole('button', { name: 'Enquire' }).getAnimations()).toHaveLength(0);
      await userEvent.click(page.getByRole('button', { name: 'Enquire' }));
      await expect(page.getByRole('status')).toBeEmptyDOMElement();
    });
  },
};

/** What does not say that it only opens something is not pressed by a script. */
export const OthersAreLeftAlone: Story = {
  play: async ({ canvasElement }) => {
    opened.mockClear();
    await early(canvasElement, <Openers />, async (page) => {
      await userEvent.click(page.getByRole('button', { name: 'Buy' }));
    }, async () => {
      await later();
      await expect(opened).not.toHaveBeenCalled();
    });
  },
};
