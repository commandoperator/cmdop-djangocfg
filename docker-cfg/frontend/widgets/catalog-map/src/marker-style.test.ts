import { describe, expect, it } from "vitest";
import { clusterText, markerStyle } from "./marker-style";

describe("markerStyle", () => {
  it("keeps the default look behind the host's variables", () => {
    const style = markerStyle("pin");
    expect(style).toContain("background:var(--catalog-map-pin-background,#176479)");
    expect(style).toContain("color:var(--catalog-map-pin-color,white)");
  });

  it("switches a highlighted pin to the active variables", () => {
    expect(markerStyle("pin", true)).toContain("var(--catalog-map-pin-active-background,#91351a)");
  });

  it("lets a group fall back to the pin's look", () => {
    const style = markerStyle("cluster");
    expect(style).toContain("var(--catalog-map-cluster-background,var(--catalog-map-pin-background,#176479))");
    expect(style).not.toContain("active");
  });

  it("lights a group holding the hovered item like a highlighted pin", () => {
    expect(markerStyle("cluster", true)).toContain(
      "var(--catalog-map-cluster-active-background,var(--catalog-map-pin-active-background,#91351a))",
    );
  });
});

describe("clusterText", () => {
  it("is the bare number without a host label", () => {
    expect(clusterText(4)).toBe("4");
  });

  it("uses the host's wording", () => {
    expect(clusterText(4, (n) => `${n} homes`)).toBe("4 homes");
  });
});
