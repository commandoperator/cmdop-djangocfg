import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";

import { McpSetupButton } from "./McpSetupButton";

/** Named and typed: an inline decorator's inferred type points into Storybook internals (TS2742). */
const frame: Decorator = (Story) => (
  <div className="flex justify-center p-8">
    <Story />
  </div>
);

/**
 * The one control a site shows, as on Cloudflare's dashboard: a pill that copies one line ("Fetch and execute the
 * appropriate instructions to set me up for Atlas from …/agent-setup/prompt.md"). The person pastes it into their
 * agent; the agent adds the server, opens the site to sign in and Allow, and verifies a read. No key is copied.
 */
const meta = {
  title: "Widgets/Mcp/Setup",
  component: McpSetupButton,
  args: { server: { url: "https://api.example.com/mcp/", alias: "atlas", name: "Atlas" } },
  decorators: [frame],
} satisfies Meta<typeof McpSetupButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Press it: the pill reads "Copied" for a few seconds. */
export const Default: Story = {};

/** With the close button the host uses to hide it. */
export const Dismissible: Story = { args: { onDismiss: () => {} } };

export const Russian: Story = { args: { locale: "ru" } };

export const Arabic: Story = { args: { locale: "ar" }, decorators: [(Story) => <div dir="rtl"><Story /></div>] };
