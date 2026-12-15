export const maxBoundaryPoints = 64;
export type CatalogMapPoint = { latitude: number; longitude: number };
export type Camera = { latitude: number; longitude: number; zoom: number };
export type CatalogMarker = {
  id: string;
  group: string;
  latitude: number;
  longitude: number;
  label: string;
  count: number;
};
/** Send a new command when the buyer chooses a market, district or project. */
export type CatalogMapNavigation =
  | Camera
  | {
      markerIds: readonly string[];
      maxZoom?: number;
    };
export type CatalogMapProps = {
  /** A MapKit JS token bound to the page's origin (hand-issued). Wins over `tokenUrl`. */
  token?: string;
  /**
   * Where to fetch short-lived tokens instead: django-cfg's `/cfg/maps/apple/token/` (JSON `{ token }`). MapKit
   * asks again whenever it needs a new one. Neither prop: the map shows its unavailable state.
   */
  tokenUrl?: string;
  locale?: string;
  initialCamera: Camera;
  navigation?: CatalogMapNavigation | null;
  markers: readonly CatalogMarker[];
  /** Open ring of published coordinates. A draft receives map taps while the host edits it. */
  boundary?: {
    points: readonly CatalogMapPoint[];
    onAddPoint?: (point: CatalogMapPoint) => void;
    /** Replace the draft with an outline traced by mouse, pen or touch. */
    onDrawStroke?: (points: CatalogMapPoint[], closed: boolean) => void;
  };
  activeId?: string | null;
  hoveredId?: string | null;
  focusZoom?: number;
  /** A shared link can restore a card while pointing the camera elsewhere. */
  focusOnSelection?: boolean;
  /** Lets the host keep a usable list when the map cannot be displayed. */
  onAvailabilityChange?: (available: boolean, retry?: () => void) => void;
  /**
   * Text of a group marker for `count` items, e.g. `(n) => \`${n} homes\``. Default: the bare number. Marker colours
   * come from `--catalog-map-pin-*` and `--catalog-map-cluster-*` CSS variables (see README).
   */
  clusterLabel?: (count: number) => string;
  /**
   * Draw a dashed ring around each group of nearby pins, marking the area its items lie in. Off by default. The ring
   * takes `--catalog-map-area-stroke`, `--catalog-map-area-fill` and `--catalog-map-area-width` (see README).
   */
  groupAreas?: boolean;
  onPick: (group: string | null) => void;
  /** Distinct host groups sharing one published location. */
  onPickGroups?: (groups: readonly string[]) => void;
  onHover?: (id: string | null) => void;
  onSettle?: (bbox: string, camera: Camera) => void;
};
