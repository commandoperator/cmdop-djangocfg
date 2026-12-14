import { describe, expect, it } from "vitest";
import { coincidentGroups, projectMarkers, visibleMarkers } from "./density";
import type { CatalogMarker } from "./types";

const marker = (
  id: string,
  longitude = 0,
  group = "building",
): CatalogMarker => ({
  id,
  longitude,
  latitude: 0,
  label: id,
  count: 1,
  group,
});
const view = { x: 0.49, y: 0.49, width: 0.02, height: 0.02, zoom: 9 };

describe("dense catalogue viewport", () => {
  it("retains a selected home and the weight and lookup of its neighbours", () => {
    const points = [marker("a"), { ...marker("b"), count: 4 }, marker("c")];
    const display = visibleMarkers(projectMarkers(points), view, "a");
    expect(display).toContain(points[0]);
    expect(display).toContainEqual(
      expect.objectContaining({ bucket: true, count: 5, group: "building" }),
    );
  });

  it("drills into mixed cells and splits nearby points when zoomed in", () => {
    const points = projectMarkers([marker("a"), marker("b", 0.005, "park")]);
    expect(visibleMarkers(points, view)).toEqual([
      expect.objectContaining({ count: 2, group: "" }),
    ]);
    expect(visibleMarkers(points, { ...view, zoom: 18 })).toHaveLength(2);
  });

  it("offers distinct projects for a shared coordinate at both densities", () => {
    const homes = [marker("a"), marker("b"), marker("c", 0, "residence")];
    const dense = visibleMarkers(projectMarkers(homes), view);
    expect(coincidentGroups(homes, homes)).toEqual(["building", "residence"]);
    expect(coincidentGroups(dense, homes)).toEqual(["building", "residence"]);
    expect(coincidentGroups([homes[0]!], homes)).toEqual([]);
    expect(coincidentGroups(homes.slice(0, 2), homes.slice(0, 2))).toEqual([]);
  });

  it("keeps nearby projects zoomable even when a bucket centroid coincides with a pin", () => {
    const homes = [marker("a"), marker("b", 0.002, "residence")];
    const dense = visibleMarkers(projectMarkers(homes), view);
    const midpoint = [marker("c", 0.001), marker("d", 0.001, "residence")];
    expect(coincidentGroups(homes, homes)).toEqual([]);
    expect(coincidentGroups(dense, midpoint)).toEqual([]);
  });

  it("pads the camera and includes both sides of a wrapped viewport", () => {
    const points = projectMarkers([
      marker("west", -179),
      marker("east", 179),
      marker("far", 0),
    ]);
    expect(
      visibleMarkers(points, { ...view, x: 0.99 }).map((m) => m.id),
    ).toEqual(["west", "east"]);
  });
});
