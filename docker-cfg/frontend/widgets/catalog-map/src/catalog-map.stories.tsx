import { useMemo, useState, type CSSProperties } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { CatalogMap } from "./catalog-map";
import type { CatalogMarker } from "./types";

const camera = { latitude: 13.743, longitude: 100.54, zoom: 13 };
const markers: CatalogMarker[] = [
  { id: "a", group: "13.743,100.540", ...camera, label: "฿3.1M", count: 1 },
  {
    id: "b",
    group: "13.743,100.540",
    latitude: 13.7431,
    longitude: 100.5402,
    label: "฿3.6M",
    count: 1,
  },
  {
    id: "c",
    group: "13.735,100.553",
    latitude: 13.735,
    longitude: 100.553,
    label: "฿5.2M",
    count: 1,
  },
];

function MarketExample({
  token,
  tokenUrl,
  points,
  groupAreas,
  initialCamera = camera,
}: {
  token: string;
  tokenUrl?: string;
  points: CatalogMarker[];
  groupAreas?: boolean;
  initialCamera?: typeof camera;
}) {
  const [group, setGroup] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [hoveredGroup, setHoveredGroup] = useState<readonly string[] | null>(null);
  return (
    <section
      style={{ display: "flex", flexWrap: "wrap", fontFamily: "system-ui" }}
    >
      <div style={{ flex: "3 1 320px", height: "65vh" }}>
        <CatalogMap
          token={token}
          tokenUrl={tokenUrl}
          markers={points}
          initialCamera={initialCamera}
          groupAreas={groupAreas}
          wheelZoom={groupAreas}
          twoFingerPan={groupAreas}
          clusterLabel={groupAreas ? (n) => `${n} homes` : undefined}
          activeId={selected}
          hoveredId={hovered}
          onHover={setHovered}
          onHoverGroup={setHoveredGroup}
          onPick={(key) => {
            setGroup(key);
            setSelected(null);
          }}
        />
      </div>
      <aside style={{ flex: "1 1 200px", padding: 16 }}>
        <h2>Bangkok properties</h2>
        {group && (
          <button onClick={() => setGroup(null)}>All properties</button>
        )}
        <ul>
          {points
            .filter((p) => !group || p.group === group)
            .map((p) => (
              <li key={p.id}>
                <button
                  aria-pressed={selected === p.id}
                  onClick={() => setSelected(p.id)}
                  onMouseEnter={() => setHovered(p.id)}
                  onMouseLeave={() => setHovered(null)}
                  style={{
                    fontWeight:
                      hovered === p.id || hoveredGroup?.includes(p.id) ? 700 : undefined,
                  }}
                >
                  Unit {p.id} · {p.label}
                </button>
              </li>
            ))}
        </ul>
      </aside>
    </section>
  );
}

// Vite exposes VITE_* variables to Storybook; read them without depending on Vite's types.
const storybookEnv = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};

const meta = {
  title: "Widgets/Catalog Map/Catalogue map",
  component: MarketExample,
  // A hand-issued token for this Storybook's origin, or a django-cfg token URL (`/cfg/maps/apple/token/`).
  args: {
    token: storybookEnv.VITE_APPLE_MAPS_TOKEN ?? "",
    tokenUrl: storybookEnv.VITE_APPLE_MAPS_TOKEN_URL || undefined,
    points: markers,
  },
  argTypes: { token: { control: false }, tokenUrl: { control: false }, points: { control: false } },
} satisfies Meta<typeof MarketExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const LiveBangkok: Story = {};
export const DenseCell: Story = {
  args: {
    points: Array.from({ length: 120 }, (_, i) => ({
      ...markers[0]!,
      id: String(i + 1),
      label: "฿" + (3 + i / 10).toFixed(1) + "M",
    })),
  },
};
// Three neighbourhoods a few kilometres apart: at city zoom each one is a group with a dashed ring around it.
const neighbourhoods = [
  { latitude: 13.744, longitude: 100.534 },
  { latitude: 13.722, longitude: 100.58 },
  { latitude: 13.79, longitude: 100.55 },
];
export const GroupAreas: Story = {
  args: {
    groupAreas: true,
    initialCamera: { latitude: 13.75, longitude: 100.555, zoom: 11.5 },
    points: neighbourhoods.flatMap((centre, n) =>
      Array.from({ length: 3 + n * 2 }, (_, i) => ({
        id: `${n}-${i}`,
        group: `${n}-${i}`,
        latitude: centre.latitude + Math.sin(i * 2.1) * 0.003,
        longitude: centre.longitude + Math.cos(i * 2.1) * 0.003,
        label: "฿" + (3 + i / 2).toFixed(1) + "M",
        count: 1,
      })),
    ),
  },
};
// A list beside a map that the host collapses with an animated width; the map keeps its place and rings.
function CollapsibleExample({
  token,
  tokenUrl,
  startHidden = false,
}: {
  token: string;
  tokenUrl?: string;
  /** Mount the map hidden with display:none, as a phone layout does, and show it on demand. */
  startHidden?: boolean;
}) {
  const [open, setOpen] = useState(!startHidden);
  return (
    <section style={{ fontFamily: "system-ui" }}>
      <button type="button" onClick={() => setOpen((value) => !value)}>
        {open ? "Hide map" : "Show map"}
      </button>
      <div style={{ display: "flex", height: "70vh", marginTop: 8 }}>
        <ul style={{ flex: "1 1 0", margin: 0, overflow: "auto" }}>
          {(GroupAreas.args?.points ?? []).map((p) => (
            <li key={p.id}>{p.label}</li>
          ))}
        </ul>
        <div
          inert={!open}
          aria-hidden={!open}
          style={
            startHidden
              ? { width: "60%", display: open ? "block" : "none" }
              : { width: open ? "60%" : 0, transition: "width 300ms ease", overflow: "hidden" }
          }
        >
          <CatalogMap
            token={token}
            tokenUrl={tokenUrl}
            markers={GroupAreas.args?.points ?? []}
            initialCamera={GroupAreas.args!.initialCamera!}
            groupAreas
            wheelZoom
            twoFingerPan
            clusterLabel={(n) => `${n} homes`}
            onPick={() => {}}
          />
        </div>
      </div>
    </section>
  );
}
export const CollapsibleMap: Story = {
  render: (args) => <CollapsibleExample token={args.token} tokenUrl={args.tokenUrl} />,
};
export const MapStartsHidden: Story = {
  render: (args) => (
    <CollapsibleExample token={args.token} tokenUrl={args.tokenUrl} startHidden />
  ),
};
export const MissingToken: Story = {
  args: { token: "", tokenUrl: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Map unavailable",
    );
    const unit = canvas.getByRole("button", { name: /Unit b/ });
    await userEvent.click(unit);
    await expect(unit).toHaveAttribute("aria-pressed", "true");
  },
};

// An itinerary: numbered stops in visiting order. Stops 2 and 3 are 150 m apart and would group; `cluster={false}`
// keeps each on its own, and `route` joins them in order.
const stops: CatalogMarker[] = [
  { id: "s1", group: "s1", latitude: 13.7500, longitude: 100.4914, label: "1", count: 1 },
  { id: "s2", group: "s2", latitude: 13.7466, longitude: 100.4930, label: "2", count: 1 },
  { id: "s3", group: "s3", latitude: 13.7453, longitude: 100.4935, label: "3", count: 1 },
  { id: "s4", group: "s4", latitude: 13.7437, longitude: 100.4889, label: "4", count: 1 },
  { id: "s5", group: "s5", latitude: 13.7400, longitude: 100.5090, label: "5", count: 1 },
];

const stopNames: Record<string, string> = {
  s1: "Grand Palace",
  s2: "Wat Pho",
  s3: "Tha Tien pier",
  s4: "Wat Arun",
  s5: "Yaowarat",
};

// Module-level: a stable value. `navigation` is a command, so a new object (an inline literal) re-frames the camera
// on every render, here on every pick.
const itineraryInitialCamera = { latitude: 13.745, longitude: 100.497, zoom: 14 };

function ItineraryExample({ token, tokenUrl }: { token: string; tokenUrl?: string }) {
  const [active, setActive] = useState<string | null>("s1");
  const navigation = useMemo(() => ({ markerIds: stops.map((s) => s.id), maxZoom: 15 }), []);
  return (
    <div
      style={
        {
          height: "65vh",
          "--catalog-map-pin-size": "30px",
          "--catalog-map-pin-padding": "0",
          "--catalog-map-pin-radius": "50%",
          "--catalog-map-pin-border-width": "2px",
          "--catalog-map-pin-shadow": "0 2px 6px rgba(0, 0, 0, 0.25)",
          "--catalog-map-pin-background": "white",
          "--catalog-map-pin-color": "#115d50",
          "--catalog-map-pin-border": "#115d50",
          "--catalog-map-pin-active-background": "#115d50",
          "--catalog-map-pin-active-color": "white",
          "--catalog-map-route-stroke": "#115d50",
        } as CSSProperties
      }
    >
      <CatalogMap
        token={token}
        tokenUrl={tokenUrl}
        markers={stops}
        initialCamera={itineraryInitialCamera}
        navigation={navigation}
        cluster={false}
        pinAnchor="center"
        route={stops.map((s) => s.id)}
        activeId={active}
        focusOnSelection={false}
        onPick={(id) => id && setActive(id)}
        renderCard={(id) => {
          const day = stops.findIndex((s) => s.id === id) + 1;
          return (
            <div style={{ padding: "14px 16px" }}>
              <div style={{ color: "#115d50", fontSize: 12, fontWeight: 600, letterSpacing: 0.4, textTransform: "uppercase" }}>
                Day {day}
              </div>
              <div style={{ margin: "2px 0 10px", fontSize: 16, fontWeight: 650 }}>{stopNames[id]}</div>
              <a href="#details" style={{ color: "#115d50", fontWeight: 600, textDecoration: "none" }}>
                Details →
              </a>
            </div>
          );
        }}
      />
    </div>
  );
}

export const Itinerary: Story = {
  render: (args) => <ItineraryExample token={args.token} tokenUrl={args.tokenUrl} />,
};
