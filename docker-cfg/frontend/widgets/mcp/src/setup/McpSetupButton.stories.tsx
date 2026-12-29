import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { StoryServer } from "../stories/server";
import { McpSetupButton } from "./McpSetupButton";

/** Named and typed: an inline decorator's inferred type points into Storybook internals (TS2742). */
const frame: Decorator = (Story) => (
  <div className="flex justify-center p-8">
    <Story />
  </div>
);

/** A box of this width, as a menu, a phone or a page gives it. */
const wide = (width: number): Decorator => {
  const Box: Decorator = (Story) => (
    <div style={{ width, maxWidth: "none", flexShrink: 0 }}>
      <Story />
    </div>
  );
  return Box;
};

const marks = (root: HTMLElement) => [...root.querySelectorAll("button svg")].filter((one) => one.getBoundingClientRect().width > 0).length;

/**
 * The one control a site shows: a pill that copies one line ("Fetch and execute the appropriate instructions to set me
 * up for Atlas from …/agent-setup/prompt.md"). The person pastes it into their agent; the agent adds the server, signs
 * in with the line's code or on the site, and verifies a read. No key is copied.
 */
const meta = {
  title: "Widgets/Mcp/Setup",
  component: McpSetupButton,
  args: { server: { url: "https://api.example.com/mcp/", alias: "atlas", name: "Atlas" } },
  decorators: [frame],
} satisfies Meta<typeof McpSetupButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** In a row that gives it no width of its own, as a footer does. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("button", { name: "Connect your agent to Atlas" })).toBeVisible();
    await expect(marks(canvasElement)).toBe(4);
  },
};

/** With the close button the host uses to hide it. */
export const Dismissible: Story = { args: { onDismiss: () => {} } };

/** In a menu 200 px wide: one mark, and the same words. */
export const Width200: Story = {
  args: { onCopied: fn() },
  decorators: [wide(200)],
  render: (args) => <StoryServer><McpSetupButton {...args} /></StoryServer>,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByRole("button", { name: "Connect your agent to Atlas" });
    await expect(button.getBoundingClientRect().width).toBeLessThanOrEqual(200);
    await expect(marks(canvasElement)).toBe(1);
    await userEvent.click(button);
    await expect(await canvas.findByRole("button", { name: "Copied" })).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent("Paste it only into your own agent.");
    await expect(args.onCopied).toHaveBeenCalledWith({ code: true });
  },
};

export const Width360: Story = { decorators: [wide(360)] };
export const Width900: Story = { decorators: [wide(900)] };

/** Long words on a small phone. */
export const French200: Story = {
  args: { server: { url: "https://api.example.com/mcp/", name: "Borealis Property Management" }, locale: "fr" },
  decorators: [wide(200)],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("button").getBoundingClientRect().width).toBeLessThanOrEqual(200);
  },
};

export const Russian: Story = { args: { locale: "ru" } };

export const RightToLeft: Story = {
  render: (args) => <div dir="rtl"><StoryServer><McpSetupButton {...args} /></StoryServer></div>,
};

/** The line carries a code: whose it is stays under the button for as long as the code lives. */
export const CodeCopied: Story = {
  render: (args) => <StoryServer><McpSetupButton {...args} /></StoryServer>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button"));
    await expect(await canvas.findByText(/It works once, for 10 minutes/)).toBeVisible();
  },
};

/** Its ten minutes are over: the line is dead, and says so. */
export const LineExpired: Story = {
  render: (args) => <StoryServer hurry><McpSetupButton {...args} /></StoryServer>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button"));
    await expect(await canvas.findByText(/This line no longer works/)).toBeVisible();
  },
};

/** No code was to be had: the line works, with a sign-in, and says so. */
export const WithoutCode: Story = {
  args: { onCopied: fn() },
  render: (args) => <StoryServer code={{ status: 503, body: null }}><McpSetupButton {...args} /></StoryServer>,
  play: async ({ canvasElement, args }) => {
    await userEvent.click(await within(canvasElement).findByRole("button"));
    await expect(await within(canvasElement).findByText(/your agent will ask you to sign in/)).toBeVisible();
    await expect(args.onCopied).toHaveBeenCalledWith({ code: false });
  },
};

const NO = { status: 403, body: { error: "refused", error_description: "You cannot connect programs to this project." } };

/** The project said no: nothing counts as copied. */
export const Refused: Story = {
  args: { choice: { project: 7 }, onCopied: fn() },
  render: (args) => <StoryServer code={NO}><McpSetupButton {...args} /></StoryServer>,
  play: async ({ canvasElement, args }) => {
    await userEvent.click(await within(canvasElement).findByRole("button"));
    await expect(await within(canvasElement).findByRole("alert")).toHaveTextContent(NO.body.error_description);
    await expect(args.onCopied).not.toHaveBeenCalled();
  },
};

/** The browser refused to copy: the line stands there to be copied by hand, with the same warning. */
export const ClipboardBlocked: Story = {
  render: (args) => <StoryServer blocked><McpSetupButton {...args} /></StoryServer>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button"));
    await expect(await canvas.findByRole("textbox")).toHaveFocus();
    await expect(canvas.getByRole("status")).toHaveTextContent("Paste it only into your own agent.");
  },
};
