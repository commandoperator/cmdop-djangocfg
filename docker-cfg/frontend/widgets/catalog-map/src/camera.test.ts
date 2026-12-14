import { describe, expect, it } from "vitest";
import { cameraZoom, resolveNavigation, worldPerPixel } from "./camera";

describe("catalogue camera address", () => {
  for (const width of [320, 1440]) {
    it(`round trips a fractional zoom at ${width}px`, () => {
      expect(cameraZoom(width, width * worldPerPixel(13.75))).toBeCloseTo(
        13.75,
      );
    });
  }
});

describe("framing a catalogue place", () => {
  const markers = [179, -179].map((longitude, i) => ({
    latitude: -8.5,
    longitude,
    id: String(i),
    group: "district",
    label: "",
    count: 1,
  }));
  const command = { markerIds: ["0", "1"] };
  it("fits the shorter arc for islands across the date line", () => {
    const phone = resolveNavigation(command, markers, 390, 640)!;
    expect(Math.abs(phone.longitude)).toBeCloseTo(180);
    expect(phone.latitude).toBeCloseTo(-8.5);
    expect(phone.zoom).toBeLessThan(
      resolveNavigation(command, markers, 1200, 640)!.zoom,
    );
  });
  it("limits zoom for a single project and ignores missing markers", () => {
    expect(
      resolveNavigation({ markerIds: ["0"], maxZoom: 13 }, markers, 390, 640)
        ?.zoom,
    ).toBe(13);
    expect(
      resolveNavigation({ markerIds: ["missing"] }, markers, 390, 640),
    ).toBeNull();
  });
});
