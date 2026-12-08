import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import "../../../styles/index.css";

import fixture from "../../core/objects/objects.fixture.json";
import { readObjects, type ObjectCard, type ObjectsCapability } from "../../core";
import { ObjectsBlock } from "./objects-block";

/**
 * Object rows (`object`, `objects`) as a reply draws them: compact rows, at most five, "Show all" under the list. Inline items,
 * ids resolved by the host (loading, then a quiet line for one that is unpublished, or for a list that failed), a missing photo, long text, and the host's
 * price formatter (the site's currency).
 */
const PHOTO = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#8aa"/><circle cx="20" cy="44" r="6" fill="#345"/><circle cx="44" cy="44" r="6" fill="#345"/><rect x="10" y="26" width="44" height="14" rx="4" fill="#567"/></svg>');
const withPhoto = (raw: unknown) => ({ ...(raw as object), image: { src: PHOTO, alt: "" } });
const one = readObjects("object", withPhoto(fixture.object))!;
const list = readObjects("objects", { ...fixture.objects, items: fixture.objects.items.map((item, i) => (i === 0 ? withPhoto(item) : item)) })!;

const CARS: Record<string, ObjectCard> = {
  "veh-1": { id: "veh-1", title: "Kia Sorento 2019", subtitle: "2.2 CRDi AT", href: "/en/catalog/kia/sorento/veh-1", image: { src: PHOTO }, price: { amount: 18900, currency: "USD" }, facts: [{ label: "Mileage", value: "61 000 km" }, { label: "Fuel", value: "Diesel" }] },
};
const resolver: ObjectsCapability = {
  cacheMs: 0,
  resolve: (ids) => new Promise((resolve) => setTimeout(() => resolve(ids.map((id) => CARS[id]).filter((card): card is ObjectCard => card !== undefined)), 600)),
};

const meta = {
  title: "Widgets/Chat/Blocks/Objects",
  component: ObjectsBlock,
  args: { kind: "objects", data: list },
  parameters: { layout: "padded", a11y: { test: "error" } },
  decorators: [(Story) => <div className="assistant-chat mx-auto max-w-md"><Story /></div>],
} satisfies Meta<typeof ObjectsBlock>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three listings: a photo with a USD figure beside the IDR price, a rent with no photo, a "Price on request" badge. "Show all" below. */
export const List: Story = {
  play: async ({ canvasElement }) => {
    const rows = canvasElement.querySelectorAll<HTMLElement>(".chat-object-row");
    await expect(rows.length).toBe(3);
    for (const row of rows) {
      const height = row.getBoundingClientRect().height;
      await expect(height).toBeGreaterThanOrEqual(72);
      await expect(height).toBeLessThanOrEqual(88);
    }
    await expect(within(canvasElement).getByRole("link", { name: "Show all" })).toBeTruthy();
  },
};

/** One car, the `object` kind. */
export const One: Story = { args: { kind: "object", data: one } };

/** The host formats prices in the currency the buyer picked in the site header. */
export const SiteCurrency: Story = { args: { data: list, objects: { formatPrice: (price) => (price.currency === "IDR" ? "€198,000" : undefined) } } };

/** `ids` the host resolves at draw time: rows load, then `veh-2` (unpublished) keeps its place as "No longer available". */
export const ResolvedIds: Story = {
  args: { data: readObjects("objects", fixture.objects_ids)!, objects: resolver },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll(".chat-object-skeleton").length).toBe(2);
    await new Promise((resolve) => setTimeout(resolve, 900));
    await expect(canvasElement.querySelectorAll("a.chat-object-row, div.chat-object-row:not(.chat-object-gone)").length).toBe(1);
    await expect(canvasElement.querySelectorAll(".chat-object-gone").length).toBe(1);
  },
};

/** The host's request fails: one quiet line for the whole list, no broken rows. */
export const ResolveFailed: Story = {
  args: { data: readObjects("objects", fixture.objects_ids)!, objects: { resolve: () => Promise.reject(new Error("offline")), cacheMs: 0 } },
  play: async ({ canvasElement }) => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await expect(canvasElement.querySelectorAll(".chat-objects-note").length).toBe(1);
    await expect(canvasElement.querySelectorAll(".chat-object-row").length).toBe(0);
  },
};

/** Long title and facts truncate in a 390px column; the price keeps its place. */
export const LongText: Story = {
  args: {
    data: readObjects("objects", { items: [{ id: "x", title: "Mercedes-Benz E-Class E 220 d 4MATIC All-Terrain Exclusive Line 2021 facelift", subtitle: "2.0 diesel, automatic, all-wheel drive, Busan port", price: { amount: 41500, currency: "USD" }, facts: [{ label: "Mileage", value: "38 000 km" }, { label: "Colour", value: "Obsidian black metallic" }, { label: "Owners", value: "1" }] }] })!,
  },
  decorators: [(Story) => <div style={{ width: 358 }}><Story /></div>],
};
