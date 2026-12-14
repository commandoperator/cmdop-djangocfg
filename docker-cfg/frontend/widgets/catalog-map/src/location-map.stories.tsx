import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { LocationMap } from "./location-map";

// Vite exposes VITE_* variables to Storybook; read them without depending on Vite's types.
const storybookEnv = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};

const meta = {
  title: "Widgets/Catalog Map/Location map",
  component: LocationMap,
  args: {
    token: storybookEnv.VITE_APPLE_MAPS_TOKEN ?? "",
    tokenUrl: storybookEnv.VITE_APPLE_MAPS_TOKEN_URL || undefined,
    latitude: 13.743,
    longitude: 100.54,
    zoom: 14,
    label: "Office",
    ariaLabel: "Office location",
    className: "h-80 w-full",
  },
  argTypes: { token: { control: false }, tokenUrl: { control: false } },
} satisfies Meta<typeof LocationMap>;
export default meta;
type Story = StoryObj<typeof meta>;

/** One place: an office or a property's area. Needs a token for this Storybook's origin. */
export const Office: Story = {};

/** No token and no token URL: the text stays, the map steps aside. */
export const MissingToken: Story = {
  args: { token: "", tokenUrl: undefined },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent("Map unavailable");
  },
};
