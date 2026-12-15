import { describe, expect, it } from "vitest";
import { cameraZoom, resolveNavigation, wheelPixels, worldPerPixel, zoomRectAround } from "./camera";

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

describe("wheel zoom", () => {
  it("keeps the point under the pointer still and clamps to the world", () => {
    const rect = { x: 0.4, y: 0.3, width: 0.1, height: 0.05 };
    const zoomed = zoomRectAround(rect, 0.5, 0.25, 0.5, 1e-6);
    expect(zoomed.width).toBeCloseTo(0.05);
    expect(zoomed.x + 0.25 * zoomed.width).toBeCloseTo(rect.x + 0.25 * rect.width);
    expect(zoomed.y + 0.5 * zoomed.height).toBeCloseTo(rect.y + 0.5 * rect.height);
    expect(zoomRectAround(rect, 100, 0.5, 0.5, 1e-6).width).toBe(1);
    expect(zoomRectAround(rect, 1e-9, 0.5, 0.5, 0.01).width).toBe(0.01);
  });
  it("reads lines and pages as pixels", () => {
    expect(wheelPixels(3, 1, 500)).toBe(48);
    expect(wheelPixels(1, 2, 500)).toBe(500);
    expect(wheelPixels(-40, 0, 500)).toBe(-40);
  });
});
