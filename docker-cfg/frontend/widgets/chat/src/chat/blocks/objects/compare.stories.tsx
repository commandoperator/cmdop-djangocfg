import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import fixture from "../../core/objects/objects.fixture.json";
import { readCompare, type ObjectCard, type ObjectsCapability } from "../../core";
import { CompareBlock } from "./compare-block";

/**
 * `compare`: two to four objects side by side. Inline items, ids the host resolves (one no longer available), loading,
 * a failed resolve, two objects, and a phone-width column where the table scrolls sideways under a fixed label column.
 */
const PHOTO = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#8aa"/><circle cx="20" cy="44" r="6" fill="#345"/><circle cx="44" cy="44" r="6" fill="#345"/><rect x="10" y="26" width="44" height="14" rx="4" fill="#567"/></svg>');
const withPhotos = (raw: typeof fixture.compare) => ({ ...raw, items: raw.items.map((item, i) => (i < 2 ? { ...item, image: { src: PHOTO, alt: "" } } : item)) });
const three = readCompare(withPhotos(fixture.compare))!;

const CARS: Record<string, ObjectCard> = {
  "veh-1": { id: "veh-1", title: "Kia Sorento 2019", href: "/en/catalog/kia/sorento/veh-1", image: { src: PHOTO }, price: { amount: 18900, currency: "USD" } },
};
const resolver: ObjectsCapability = {
  cacheMs: 0,
  resolve: (ids) => new Promise((resolve) => setTimeout(() => resolve(ids.map((id) => CARS[id]).filter((card): card is ObjectCard => card !== undefined)), 600)),
};

const meta = {
  title: "Widgets/Chat/Blocks/Compare",
  component: CompareBlock,
  args: { data: three },
  parameters: { layout: "padded", a11y: { test: "error" } },
  decorators: [(Story) => <div className="assistant-chat mx-auto max-w-md"><Story /></div>],
} satisfies Meta<typeof CompareBlock>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three cars: the cheapest known price, the lowest mileage and the newest year are marked; the unknown price is not. */
export const Inline: Story = {
  play: async ({ canvasElement }) => {
    const best = [...canvasElement.querySelectorAll("td[data-best]")].map((td) => td.textContent);
    await expect(best).toEqual(["$18,900 (best)", "38 000 km (best)", "2020 (best)"]);
    await expect(canvasElement.querySelectorAll("tbody tr").length).toBe(4);
  },
};

/** Two objects, no title: the table is named "Comparison" for screen readers. */
export const Two: Story = {
  args: { data: readCompare({ items: three.rows && "items" in three ? three.items.slice(0, 2) : [], rows: [{ label: "Year", values: ["2019", "2020"], better: "high", numbers: [2019, 2020] }] })! },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector(".chat-compare-scroll")?.getAttribute("aria-label")).toBe("Comparison");
  },
};

/** ids resolved by the host: loading heads first, then `veh-2` (no longer available) keeps a muted column and never wins. */
export const ResolvedIds: Story = {
  args: { data: readCompare(fixture.compare_ids)!, objects: resolver },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll(".chat-compare-head.chat-object-skeleton").length).toBe(2);
    await new Promise((resolve) => setTimeout(resolve, 900));
    await expect(canvasElement.querySelectorAll(".chat-compare-gone").length).toBe(1);
    await expect(canvasElement.querySelectorAll("td[data-best]").length).toBe(0);
  },
};

/** The host's request fails: one quiet line, no table. */
export const ResolveFailed: Story = {
  args: { data: readCompare(fixture.compare_ids)!, objects: { resolve: () => Promise.reject(new Error("offline")), cacheMs: 0 } },
  play: async ({ canvasElement }) => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await expect(canvasElement.querySelectorAll(".chat-objects-note").length).toBe(1);
    await expect(canvasElement.querySelector("table")).toBeNull();
  },
};

/** A phone-width column: four objects scroll sideways, the label column stays in place. */
export const PhoneWidth: Story = {
  args: {
    data: readCompare({
      ...withPhotos(fixture.compare),
      items: [...withPhotos(fixture.compare).items, { id: "veh-11", title: "Mercedes-Benz GLE 450 4MATIC Coupe AMG Line 2021", price: { amount: 64900, currency: "USD" } }],
      rows: fixture.compare.rows.map((row) => ({ ...row, values: [...row.values, row.label === "Year" ? "2021" : "\u2014"], ...(row.numbers ? { numbers: [...row.numbers, row.label === "Year" ? 2021 : null] } : {}) })),
    })!,
  },
  decorators: [(Story) => <div style={{ width: 358 }}><Story /></div>],
  play: async ({ canvasElement }) => {
    const box = canvasElement.querySelector(".chat-compare-scroll") as HTMLElement;
    await expect(box.scrollWidth).toBeGreaterThan(box.clientWidth);
  },
};
