import type { Meta, StoryObj } from "@storybook/react-vite";

import { ApprovalBlock, AskBlock, ChangesBlock, RequestConfirmBlock } from "./index";
import type { RequestConfirmPayload } from "./index";

/**
 * The interactive blocks an answer can carry, drawn straight from their payloads (the chat wires the same components to its store through `BlockRenderer`, with `kind` ask / approval / changes).
 * Each is shown open and settled: a settled block is what a reloaded transcript draws.
 */
const noop = () => undefined;

const meta = {
  title: "Widgets/Chat/Blocks",
  component: AskBlock,
  // Every story draws its own block through `render`; these only satisfy the component's required props.
  args: { data: { options: [], other: true }, onAnswer: noop },
  parameters: { layout: "padded" },
  decorators: [(Story) => <div className="mx-auto max-w-md"><Story /></div>],
} satisfies Meta<typeof AskBlock>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Question: Story = {
  render: () => (
    <AskBlock
      data={{ question: "Which Tenerife contact should I keep?", options: [{ label: "Katerina Gordeeva", description: "Added 2 March" }, { label: "Helen" }, { label: "Nika" }], other: "Someone else…" }}
      onAnswer={noop}
    />
  ),
};

export const QuestionSettled: Story = {
  render: () => <AskBlock data={{ question: "Apply to every contact?", options: [{ label: "Yes" }, { label: "No" }], other: false }} onAnswer={noop} settled />,
};

export const FreeAnswer: Story = {
  render: () => <AskBlock data={{ question: "What should the database be called?", options: [], other: true }} onAnswer={noop} />,
};

export const Approval: Story = {
  render: () => (
    <ApprovalBlock
      data={{ summary: "Store export dates as timestamps", changes: [{ path: "export.created_at", from: "text", to: "timestamp" }, { path: "export.updated_at", from: "text", to: "timestamp" }] }}
      onDecide={noop}
    />
  ),
};

export const Changes: Story = {
  render: () => (
    <ChangesBlock
      data={{ title: "Merged the contacts and updated the review list", undoable: true, items: ["Katerina Gordeeva", "Helen", "Ваня Тюменев", "Nika", "Alan Tenerifebook", "Yauhenu Tenerifebook"].map((label) => ({ label })) }}
      onUndo={noop}
    />
  ),
};

const REQUEST: RequestConfirmPayload = {
  id: "7d0f",
  text: "Hello, I would like to see the three-bedroom villa near the beach on Saturday morning. Is it free from 1 March, and may we bring a dog?",
  about: "Villa Mirador, 3 bedrooms",
  recipient: "The listing's agent",
  contact: ["a•••@example.com", "••• 42"],
  asks: [],
  consent: { text: "we pass your name, contact and this text to the agent of the listing.", version: "1" },
  writeUrl: "/contact",
};
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The assistant wrote it, the person sends it. Press Send to see the end of it. */
export const RequestToSend: Story = {
  render: () => <RequestConfirmBlock data={REQUEST} onSend={async () => { await wait(600); return { state: "sent", reference: "INQ-1042" }; }} />,
};

export const RequestWithoutAContact: Story = {
  render: () => <RequestConfirmBlock data={{ ...REQUEST, contact: [], asks: ["email", "phone"] }} onSend={async () => ({ state: "sent" })} />,
};

export const RequestSent: Story = {
  render: () => <RequestConfirmBlock data={{ ...REQUEST, state: "sent", reference: "INQ-1042" }} onSend={async () => ({ state: "sent" })} />,
};

export const RequestRefused: Story = {
  render: () => <RequestConfirmBlock data={{ ...REQUEST, state: "refused", reason: "This listing is no longer for rent." }} onSend={async () => ({ state: "sent" })} />,
};

export const RequestThatFails: Story = {
  render: () => <RequestConfirmBlock data={REQUEST} onSend={async () => { throw Object.assign(new Error(), { status: 503 }); }} />,
};
