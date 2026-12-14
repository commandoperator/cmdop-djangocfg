import type { ExampleHome } from "./markets";

// The demo host filters its fixtures locally. A remote catalogue receives this same bbox.
export function homesInViewport(homes: ExampleHome[], bbox: string | null) {
  if (!bbox) return homes;
  const [west, south, east, north] = bbox.split(",").map(Number) as [
    number,
    number,
    number,
    number,
  ];
  const span = east >= west ? east - west : (east - west + 360) % 360;
  return homes.filter(({ pin }) => {
    if (!pin || pin.latitude < south || pin.latitude > north) return false;
    const offset = (((pin.longitude - west) % 360) + 360) % 360;
    return span >= 360 || offset <= span + 1e-10;
  });
}
