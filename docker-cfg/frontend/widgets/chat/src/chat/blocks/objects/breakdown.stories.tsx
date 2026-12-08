import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import fixture from "../../core/objects/objects.fixture.json";
import { readBreakdown } from "../../core";
import { BreakdownBlock } from "./breakdown-block";

/** `breakdown`: a calculation as lines and a total (an order, a quote, a fee schedule). The site's currency, a phone column, no link. */
const order = readBreakdown(fixture.breakdown)!;

const meta = {
  title: "Widgets/Chat/Blocks/Breakdown",
  component: BreakdownBlock,
  args: { data: order },
  parameters: { layout: "padded", a11y: { test: "error" } },
  decorators: [(Story) => <div className="assistant-chat mx-auto max-w-md"><Story /></div>],
} satisfies Meta<typeof BreakdownBlock>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Five lines in whole dollars (no cents anywhere), a discount with a real minus, the total as the tool sent it, a footnote and the order link. */
export const OrderTotal: Story = {
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll(".chat-breakdown-line").length).toBe(6);
    await expect(canvasElement.querySelector(".chat-breakdown-total dd")?.textContent).toBe("$854");
    await expect(canvasElement.querySelector("[data-negative] dd")?.textContent).toBe("\u2212$55");
    await expect(canvasElement.querySelector(".chat-objects-more")?.textContent).toBe("Open the order");
  },
};

/** The host formats amounts in the buyer's currency (here a fixed EUR rate for the story). */
export const SiteCurrency: Story = {
  args: { objects: { formatPrice: (price) => `\u20ac${Math.round(price.amount * 0.92).toLocaleString("en")}` } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector(".chat-breakdown-total dd")?.textContent).toBe("\u20ac786");
  },
};

/** A phone-width column with a long title and long labels: labels wrap, amounts keep their column. */
export const PhoneWidth: Story = {
  args: {
    data: readBreakdown({
      ...fixture.breakdown,
      title: "Height-adjustable standing desk with a solid oak top and a cable tray, delivered to the fourth floor and assembled",
      lines: [...fixture.breakdown.lines, { label: "Removal and recycling of the old desk and all of the packaging", amount: 45 }],
      more: undefined,
    })!,
  },
  decorators: [(Story) => <div style={{ width: 320 }}><Story /></div>],
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector(".chat-objects-more")).toBeNull();
  },
};
