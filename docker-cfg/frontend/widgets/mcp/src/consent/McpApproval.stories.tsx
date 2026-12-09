import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";

import { McpApprovalView } from "./McpApproval";

/** Named and typed: an inline decorator's inferred type points into Storybook internals (TS2742). */
const frame: Decorator = (Story) => (
  <div className="max-w-md">
    <Story />
  </div>
);

/**
 * The MCP consent card `McpConsentPage` shows when an assistant sends the person to
 * `/connect/mcp/authorize#request=…` (`McpConsentPage`). Nothing is sent on arrival: only Allow or Cancel decides.
 * The destination host is the fact to decide on; the client name is self-declared.
 */
const meta = {
  title: "Widgets/Mcp/Consent",
  component: McpApprovalView,
  args: {
    view: { kind: "ready" },
    client: "Claude",
    host: "claude.ai",
    loopback: false,
    onDecide: () => {},
  },
  decorators: [frame],
} satisfies Meta<typeof McpApprovalView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Waiting for the person. */
export const Ready: Story = {};

/** A local client (Claude Code, Codex): any program on the machine could listen there, so it says so. */
export const Loopback: Story = { args: { client: "Claude Code", host: "localhost:53122", loopback: true } };

/** An older server sent no readable destination: the card still asks, with a caution instead of the host. */
export const NoHost: Story = { args: { host: undefined } };

/** After Allow, while the server answers: both buttons disabled. */
export const Sending: Story = { args: { view: { kind: "sending" } } };

/** The server failed or was unreachable: the message shows and the same request can be answered again. */
export const Retry: Story = { args: { view: { kind: "rejected", message: "Could not reach the server. Try again in a moment.", retry: true } } };

/** The request expired (400): no buttons, start again from the assistant. */
export const Expired: Story = {
  args: { view: { kind: "rejected", message: "This request has expired. Start the connection again from your assistant.", retry: false } },
};

/** Allow went through; the browser is returning to the assistant. */
export const Approved: Story = { args: { view: { kind: "approved" } } };

/** Cancel went through; the assistant receives access_denied. */
export const Denied: Story = { args: { view: { kind: "denied" } } };

/** Right-to-left: the host stays left-to-right inside the Arabic sentence. */
export const Arabic: Story = {
  args: { locale: "ar", client: "Claude Code", host: "127.0.0.1:3118", loopback: true },
  decorators: [
    (Story) => (
      <div dir="rtl" lang="ar">
        <Story />
      </div>
    ),
  ],
};
