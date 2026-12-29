import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { StoryServer } from "../stories/server";
import { McpAgents } from "./McpAgents";

const ROWS = [
  { id: "1", client: "Claude", client_host: "claude.ai", value: "project:7 write", created_at: "2026-12-01T09:00:00Z", last_used_at: "2026-12-28T08:20:00Z", expires_at: "2027-03-01T09:00:00Z" },
  { id: "2", client: "codex/1.2", client_host: "", value: "project:9 read", created_at: "2026-12-20T09:00:00Z", last_used_at: null, expires_at: null },
];

const wide = (width: number): Decorator => {
  const Box: Decorator = (Story) => (
    <div style={{ width }}>
      <Story />
    </div>
  );
  return Box;
};

/** All that a settings page needs around "Connect your agent". The heading is the page's, so there is none here. */
const meta = {
  title: "Widgets/Mcp/Agents",
  component: McpAgents,
  args: {
    locale: "en",
    server: { url: "https://api.example.com/mcp/", name: "Atlas" },
    questions: ["What is due this week?", "Which tasks have had no reply for more than three days, and who has them?", "Write a short report on yesterday."],
    describe: ({ value }) => (value.endsWith("write") ? "Reads and changes the project Atlas" : "Reads the project Borealis"),
  },
} satisfies Meta<typeof McpAgents>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing is connected yet: it says what happens after connecting. */
export const Empty: Story = {
  render: (args) => <StoryServer><McpAgents {...args} /></StoryServer>,
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(/Once your agent has connected, it appears here/)).toBeVisible();
  },
};

export const TwoConnections: Story = { render: (args) => <StoryServer rows={ROWS}><McpAgents {...args} /></StoryServer> };

export const Width200: Story = {
  decorators: [wide(200)],
  render: (args) => <StoryServer rows={ROWS}><McpAgents {...args} /></StoryServer>,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText("Claude");
    const box = canvasElement.querySelector<HTMLElement>("div[style]")!;
    await expect(box.scrollWidth).toBeLessThanOrEqual(200);
  },
};
export const Width360: Story = { decorators: [wide(360)], render: (args) => <StoryServer rows={ROWS}><McpAgents {...args} /></StoryServer> };
export const Width900: Story = { decorators: [wide(900)], render: (args) => <StoryServer rows={ROWS}><McpAgents {...args} /></StoryServer> };

export const RightToLeft: Story = { render: (args) => <div dir="rtl"><StoryServer rows={ROWS}><McpAgents {...args} /></StoryServer></div> };
export const Russian: Story = { args: { locale: "ru" }, render: (args) => <StoryServer><McpAgents {...args} /></StoryServer> };

/** The host's own part between the button and the rest, and its own sentence. */
export const HostPart: Story = {
  args: {
    about: "Your agent can read and change the projects you tick here.",
    children: (
      <label className="flex min-h-10 items-center gap-2">
        <input type="checkbox" defaultChecked /> Project Atlas
      </label>
    ),
  },
  render: (args) => <StoryServer><McpAgents {...args} /></StoryServer>,
};

export const CodeCopied: Story = {
  render: (args) => <StoryServer><McpAgents {...args} /></StoryServer>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Connect your agent to Atlas" }));
    await expect(await canvas.findByText(/Paste it only into your own agent/)).toBeVisible();
  },
};

/** Nobody connected within the ten minutes. */
export const LineExpired: Story = {
  render: (args) => <StoryServer hurry><McpAgents {...args} /></StoryServer>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Connect your agent to Atlas" }));
    await expect(await canvas.findByText(/This line no longer works/)).toBeVisible();
  },
};

/** Disconnect asks once, in place. */
export const AskingToDisconnect: Story = {
  render: (args) => <StoryServer rows={ROWS}><McpAgents {...args} /></StoryServer>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect: Claude" }));
    await expect(await canvas.findByText("Disconnect Claude? It loses access at once.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Keep" })).toHaveFocus();
  },
};

export const ClipboardBlocked: Story = {
  render: (args) => <StoryServer blocked><McpAgents {...args} /></StoryServer>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Connect your agent to Atlas" }));
    await expect(await canvas.findByRole("textbox")).toBeVisible();
  },
};

export const ListFailed: Story = {
  render: (args) => <StoryServer rows={null}><McpAgents {...args} /></StoryServer>,
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole("alert")).toHaveTextContent("The list could not be loaded.");
  },
};

/** A guest: the button, and no list. */
export const SignedOut: Story = { render: (args) => <StoryServer signedIn={false}><McpAgents {...args} /></StoryServer> };
