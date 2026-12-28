import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { StoryAuth } from "../stories/auth";
import { McpApproval, McpApprovalView } from "./McpApproval";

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

const asked = fn();

/** The card with a project's own field, against a server that says no to the first project. */
function WithProject() {
  const [project, setProject] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const real = window.fetch;
    window.fetch = async (input, init) => {
      if (!String(input).endsWith("/oauth/approve/")) return real(input, init);
      asked(JSON.parse(String(init?.body)));
      return Response.json({ error: "refused", error_description: "You do not belong to Atlas." }, { status: 403 });
    };
    setReady(true);
    return () => {
      window.fetch = real;
    };
  }, []);
  if (!ready) return null;
  return (
    <StoryAuth session="signedIn">
      <McpApproval request="signed" server={{ url: "https://api.example.com/mcp/" }} choice={{ project }} canAllow={project !== ""}>
        <label className="flex flex-col gap-1 text-foreground">
          Which project may it use?
          <select value={project} onChange={(event) => setProject(event.target.value)} className="min-h-10 rounded-md border border-border bg-background px-2">
            <option value="">Choose…</option>
            <option value="7">Atlas</option>
            <option value="9">Borealis</option>
          </select>
        </label>
      </McpApproval>
    </StoryAuth>
  );
}

/** Allow stays shut until something is chosen, Cancel does not; what the project refuses is quoted, and another choice can follow. */
export const AsksForAProject: Story = {
  render: () => <WithProject />,
  play: async ({ canvasElement }) => {
    asked.mockClear();
    const canvas = within(canvasElement);
    const allow = await canvas.findByRole("button", { name: "Allow" });
    await expect(allow).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Cancel" })).toBeEnabled();
    await userEvent.selectOptions(canvas.getByRole("combobox"), "7");
    await userEvent.click(allow);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("You do not belong to Atlas.");
    await expect(asked).toHaveBeenCalledWith({ request: "signed", allow: true, choice: { project: "7" } });
    await expect(canvas.getByRole("button", { name: "Allow" })).toBeEnabled();
  },
};
