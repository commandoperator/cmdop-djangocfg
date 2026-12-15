/**
 * Inline styles for the map's own marker elements. MapKit renders them outside React, so a host themes them through
 * CSS variables set on any ancestor of the map; the fallbacks are the widget's default look.
 */
export type MarkerKind = "pin" | "cluster";

const base =
  // A grid centres the label; with a size set (min-width = height) a short label makes a true circle.
  "display:grid;place-items:center;box-sizing:border-box;white-space:nowrap;cursor:pointer;" +
  "min-width:var(--catalog-map-pin-size,0);height:var(--catalog-map-pin-size,auto);" +
  "padding:var(--catalog-map-pin-padding,4px 8px);" +
  "border-radius:var(--catalog-map-pin-radius,16px);" +
  "font:var(--catalog-map-pin-font,600 13px system-ui);" +
  "box-shadow:var(--catalog-map-pin-shadow,none);";

const pin = {
  background: "var(--catalog-map-pin-background,#176479)",
  color: "var(--catalog-map-pin-color,white)",
  border: "var(--catalog-map-pin-border,white)",
};

const active = {
  background: "var(--catalog-map-pin-active-background,#91351a)",
  color: `var(--catalog-map-pin-active-color,${pin.color})`,
  border: `var(--catalog-map-pin-active-border,${pin.border})`,
};

// A group falls back to the pin's look, so a host that themes only pins still gets matching groups.
const cluster = {
  background: `var(--catalog-map-cluster-background,${pin.background})`,
  color: `var(--catalog-map-cluster-color,${pin.color})`,
  border: `var(--catalog-map-cluster-border,${pin.border})`,
};

// A highlighted group (it holds the hovered item) takes the highlighted pin's look unless themed on its own.
const clusterActive = {
  background: `var(--catalog-map-cluster-active-background,${active.background})`,
  color: `var(--catalog-map-cluster-active-color,${active.color})`,
  border: `var(--catalog-map-cluster-active-border,${active.border})`,
};

export function markerStyle(kind: MarkerKind, highlighted = false): string {
  const look =
    kind === "cluster" ? (highlighted ? clusterActive : cluster) : highlighted ? active : pin;
  return `${base}background:${look.background};color:${look.color};border:var(--catalog-map-pin-border-width,1px) solid ${look.border};`;
}

/** Class name and style for a marker element; `data-active` marks the highlighted pin or group for host CSS. */
export function paintMarker(element: HTMLElement, kind: MarkerKind, highlighted = false) {
  element.className = kind === "cluster" ? "catalog-map-cluster" : "catalog-map-pin";
  element.style.cssText = markerStyle(kind, highlighted);
  if (highlighted) element.dataset.active = "";
  else delete element.dataset.active;
}

/** The label of a group of `count` items: the host's wording, or the bare number. */
export function clusterText(count: number, label?: (count: number) => string): string {
  return label ? label(count) : String(count);
}
