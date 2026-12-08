import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactElement } from "react";

import { StoryAuth } from "../stories/auth";
import { McpConsentPage } from "./McpConsentPage";

/** A signed request as django-cfg seals it (`base64url(json):timestamp:signature`); only the display part is read here. */
const request = (dest: string, name: string) =>
  `${btoa(JSON.stringify({ name, dest })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}:story:signature`;

/**
 * The page a host mounts at `/connect/mcp/authorize`. An assistant's authorize redirect lands on
 * `#request=…`; a signed-in user sees Allow / Cancel, a guest is sent to sign in first.
 */
const meta: Meta<typeof McpConsentPage> = {
  title: "Widgets/Mcp/ConsentPage",
  component: McpConsentPage,
  args: { server: { url: "https://api.example.com/mcp/" } },
};

export default meta;
type Story = StoryObj<typeof McpConsentPage>;

const at = (hash: string) => (Story: () => ReactElement) => {
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${hash}`);
  return (
    <StoryAuth session="signedIn">
      <Story />
    </StoryAuth>
  );
};

/** claude.ai asks. */
export const Hosted: Story = { decorators: [at(`#request=${request("claude.ai", "Claude")}&client=Claude`)] };

/** Claude Code on the person's machine: the loopback warning shows. */
export const Local: Story = { decorators: [at(`#request=${request("localhost:53122", "Claude Code")}&client=Claude%20Code`)] };

/** Opened without a request (or the link lost it). */
export const NoRequest: Story = { decorators: [at("")] };
