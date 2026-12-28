import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import {
  CheckoutForm,
  PaymentProvider,
  createMockPaymentAdapter,
  type MockOutcome,
} from '@djangocfg/payments';

/**
 * The provider-agnostic checkout shell, driven end-to-end by the MOCK adapter
 * (no Stripe key, no network). Press "Pay" to walk the real state machine:
 * idle → creating → requires_payment → processing → terminal state. Each story
 * pins a different mock outcome so every terminal branch is browsable.
 */
const meta: Meta<typeof CheckoutForm> = {
  title: 'Packages/Payments/CheckoutForm',
  component: CheckoutForm,
  tags: ['autodocs'],
  parameters: { layout: 'centered' },
  args: {
    amount: 2900,
    currency: 'usd',
    reference: { kind: 'order', id: 'ord_demo' },
    summaryTitle: 'Pro plan',
    summaryNote: 'Billed monthly',
    isMock: true,
  },
  argTypes: {
    // Adapter-injected, not knobs.
    reference: { table: { disable: true } },
    elementsContext: { table: { disable: true } },
    paymentField: { table: { disable: true } },
    checkout: { table: { disable: true } },
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

/** Fresh adapter per story so replays don't share intent state. */
function withMock(outcome: MockOutcome) {
  return function MockDecorator(StoryFn: React.ComponentType) {
    return (
      <PaymentProvider adapter={createMockPaymentAdapter({ outcome })}>
        <div className="w-96">
          <StoryFn />
        </div>
      </PaymentProvider>
    );
  };
}

/** Happy path — Pay resolves to `succeeded` (CTA flips to "Paid"). */
export const Success: Story = {
  decorators: [withMock('succeeded')],
};

/** Everything the adapter was asked to do, for the double-submit story. */
const calls: string[] = [];

/**
 * Submits again at the worst moment: the intent exists, its confirm has just
 * begun. `requestSubmit` ignores a disabled button, as Enter does in the short
 * time when the button is live between the two steps.
 */
function DoubleSubmitDemo(props: React.ComponentProps<typeof CheckoutForm>) {
  const [adapter] = useState(() => {
    const mock = createMockPaymentAdapter({ outcome: 'succeeded', latencyMs: 20 });
    const submitAgain = () => document.querySelector<HTMLFormElement>('.double-submit')?.requestSubmit();
    return {
      ...mock,
      createIntent: (input: Parameters<typeof mock.createIntent>[0]) => {
        calls.push('create');
        return mock.createIntent(input);
      },
      confirm: (args: Parameters<typeof mock.confirm>[0]) => {
        calls.push('confirm');
        // Bounded, so that a form without the guard fails the count and does not loop.
        if (calls.length < 6) queueMicrotask(submitAgain);
        return mock.confirm(args);
      },
    };
  });
  return (
    <PaymentProvider adapter={adapter}>
      <CheckoutForm {...props} className="double-submit w-96" />
    </PaymentProvider>
  );
}

/** Three submits at once and one more during the confirm: one intent, one charge. */
export const DoubleSubmit: Story = {
  tags: ['contract'],
  render: (args) => <DoubleSubmitDemo {...args} />,
  play: async ({ canvasElement }) => {
    calls.length = 0;
    const form = canvasElement.querySelector('form');
    if (!form) throw new Error('The checkout form is not on the page.');
    form.requestSubmit();
    form.requestSubmit();
    form.requestSubmit();
    await waitFor(() => expect(within(canvasElement).getByText('Paid')).toBeInTheDocument());
    await expect(calls).toEqual(['create', 'confirm']);
  },
};

/** Card declined — terminal `failed` state renders the error alert. */
export const Declined: Story = {
  decorators: [withMock('failed')],
};

/** 3DS challenge — `requires_action` renders the authentication alert. */
export const RequiresAction: Story = {
  decorators: [withMock('requires_action')],
};

/** No summary block (bare field + CTA) with a cancel affordance. */
export const Minimal: Story = {
  decorators: [withMock('succeeded')],
  args: {
    summaryTitle: undefined,
    summaryNote: undefined,
    onCancel: () => {},
  },
};
