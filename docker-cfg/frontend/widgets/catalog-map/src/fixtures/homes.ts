import { boundaryContains, type SearchBoundary } from "../boundary";
import type { ExampleMarket } from "./markets";
import { homesInViewport } from "./viewport-homes";

// Test fixtures: how a catalogue host combines its filters, the applied viewport and a drawn boundary.
type Filters = {
  area: string;
  beds: number;
  bbox: string | null;
  boundary: SearchBoundary | null;
};
export function filterExampleHomes(
  market: ExampleMarket,
  { area, beds, bbox, boundary }: Filters,
) {
  const matches = market.homes.filter(
    (home) => (!area || home.area === area) && home.beds >= beds,
  );
  const visible = homesInViewport(matches, bbox);
  return boundary
    ? visible.filter((h) => h.pin && boundaryContains(boundary, h.pin))
    : visible;
}
