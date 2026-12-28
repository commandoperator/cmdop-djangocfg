import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState, type ReactNode } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { StoryAuth } from "../stories/auth";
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

/** A signed-in person, the server's answer to the request for a code, and a clipboard that always takes the text. */
function SignedIn({ status, body, children }: { status: number; body: unknown; children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const real = window.fetch;
    const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    window.fetch = async (input, init) => (String(input).endsWith("/agent-setup/code") ? Response.json(body, { status }) : real(input, init));
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => {} } });
    setReady(true);
    return () => {
      window.fetch = real;
      if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
    };
  }, [status, body]);
  return ready ? <StoryAuth session="signedIn">{children}</StoryAuth> : null;
}

const CODE = { code: "ABCD-EFGH-JKLM", expires_in: 600 };
const NONE = { error: "unavailable" };
const NO = { error: "refused", error_description: "You cannot connect programs to this project." };

/** In a menu 208 px wide. */
export const Compact: Story = {
  args: { size: "compact", onCopied: fn() },
  render: (args) => <SignedIn status={200} body={CODE}><div style={{ width: 208 }}><McpSetupButton {...args} /></div></SignedIn>,
  play: async ({ canvasElement, args }) => {
    const button = await within(canvasElement).findByRole("button", { name: "Connect your agent" });
    await expect(button.getBoundingClientRect().width).toBeLessThanOrEqual(208);
    await userEvent.click(button);
    await expect(await within(canvasElement).findByRole("button", { name: "Copied" })).toBeVisible();
    await expect(args.onCopied).toHaveBeenCalledWith({ code: true });
  },
};

/** The full label on a small phone. */
export const Phone: Story = {
  args: { server: { url: "https://api.example.com/mcp/", name: "Borealis Property Management" }, locale: "de" },
  render: (args) => <div style={{ width: 320 }}><McpSetupButton {...args} /></div>,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("button").getBoundingClientRect().width).toBeLessThanOrEqual(320);
  },
};

/** No code was to be had: the line works, with a sign-in, and says so. */
export const WithoutCode: Story = {
  args: { onCopied: fn() },
  render: (args) => <SignedIn status={503} body={NONE}><McpSetupButton {...args} /></SignedIn>,
  play: async ({ canvasElement, args }) => {
    await userEvent.click(await within(canvasElement).findByRole("button"));
    await expect(await within(canvasElement).findByText(/your agent will ask you to sign in/)).toBeVisible();
    await expect(args.onCopied).toHaveBeenCalledWith({ code: false });
  },
};

/** The project said no: nothing counts as copied. */
export const Refused: Story = {
  args: { choice: { project: 7 }, onCopied: fn() },
  render: (args) => <SignedIn status={403} body={NO}><McpSetupButton {...args} /></SignedIn>,
  play: async ({ canvasElement, args }) => {
    await userEvent.click(await within(canvasElement).findByRole("button"));
    await expect(await within(canvasElement).findByRole("alert")).toHaveTextContent(NO.error_description);
    await expect(args.onCopied).not.toHaveBeenCalled();
  },
};
