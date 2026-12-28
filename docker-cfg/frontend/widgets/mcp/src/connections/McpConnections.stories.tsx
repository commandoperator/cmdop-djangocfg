import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState, type ReactNode } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { StoryAuth } from "../stories/auth";
import { McpConnections } from "./McpConnections";

const ROWS = [
  { id: "1", client: "Claude", client_host: "claude.ai", value: "project:7 write", created_at: "2026-12-01T09:00:00Z", last_used_at: "2026-12-28T08:20:00Z", expires_at: "2027-03-01T09:00:00Z" },
  { id: "2", client: "codex/1.2", client_host: "", value: "project:9 read", created_at: "2026-12-20T09:00:00Z", last_used_at: null, expires_at: null },
];

/** Answers the two addresses of the list in the page itself; everything else goes on to the network. */
function Server({ rows, refuse, children }: { rows: unknown[] | null; refuse?: boolean; children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const real = window.fetch;
    window.fetch = async (input, init) => {
      if (!String(input).includes("/cfg/mcp/connections/")) return real(input, init);
      if (init?.method === "DELETE") return new Response(null, { status: refuse ? 503 : 204 });
      return rows ? Response.json({ connections: rows }) : new Response(null, { status: 503 });
    };
    setReady(true);
    return () => {
      window.fetch = real;
    };
  }, [rows, refuse]);
  return ready ? <StoryAuth session="signedIn">{children}</StoryAuth> : null;
}

/** The programs that a person connected, for a settings or security page. */
const meta = {
  title: "Widgets/Mcp/Connections",
  component: McpConnections,
  args: { locale: "en", server: { url: "https://api.example.com/mcp/" } },
  decorators: [(Story) => <div style={{ maxWidth: 560 }}><Story /></div>],
} satisfies Meta<typeof McpConnections>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One is ended after a question; the other stays. */
export const List: Story = {
  args: { describe: ({ value }) => (value.endsWith("write") ? "Reads and changes the project Atlas" : "Reads the project Borealis") },
  render: (args) => <Server rows={ROWS}><McpConnections {...args} /></Server>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect: Claude" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("Disconnect Claude?");
    await expect(canvas.getByRole("button", { name: "Keep" })).toHaveFocus();
    await userEvent.click(canvas.getByRole("button", { name: "Keep" }));
    await userEvent.click(canvas.getByRole("button", { name: "Disconnect: Claude" }));
    await userEvent.click(canvas.getByRole("button", { name: "Disconnect" }));
    await waitFor(() => expect(canvas.queryByText("claude.ai")).toBeNull());
    await expect(canvas.getByText("codex/1.2")).toBeVisible();
  },
};

/** The server did not end it, so it stays in the list and says so. */
export const NotEnded: Story = {
  render: (args) => <Server rows={ROWS} refuse><McpConnections {...args} /></Server>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect: Claude" }));
    await userEvent.click(canvas.getByRole("button", { name: "Disconnect" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Claude is still connected.");
    await expect(canvas.getByText("claude.ai")).toBeVisible();
  },
};

export const Russian: Story = { args: { locale: "ru" }, render: (args) => <Server rows={ROWS}><McpConnections {...args} /></Server> };
export const RightToLeft: Story = { args: { locale: "ar" }, render: (args) => <div dir="rtl"><Server rows={ROWS}><McpConnections {...args} /></Server></div> };
export const Empty: Story = { render: (args) => <Server rows={[]}><McpConnections {...args} /></Server> };
export const Failed: Story = { render: (args) => <Server rows={null}><McpConnections {...args} /></Server> };
