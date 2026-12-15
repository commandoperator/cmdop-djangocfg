import type { ReactNode } from "react";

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
  /**
   * Group nearby pins into one marker. On by default; `false` keeps every pin on its own at every zoom, for a short
   * list whose items must each stay visible, such as the numbered stops of an itinerary.
   */
  cluster?: boolean;
  /**
   * Marker ids in visiting order: draws a line through those pins, in that order (unknown ids are skipped). Pair it
   * with `cluster={false}`. The line takes `--catalog-map-route-stroke` and `--catalog-map-route-width` (see README).
   */
  route?: readonly string[];
  /** How far each leg of the `route` bows, as a share of its length. Default 0: straight lines. */
  routeCurve?: number;
  /**
   * Where a pin sits on its point. `"bottom"` (default) puts the pin's bottom edge on it, like a price tag pointing at
   * a home. `"center"` centres the pin on it: use it for round pins, so a `route` runs through their middles.
   */
  pinAnchor?: "bottom" | "center";
  /**
   * A card for the selected item (`activeId`), drawn over the map beside its pin and following it as the camera
   * moves. The host renders the content (photo, title, a link); the widget gives the frame, styled with
   * `--catalog-map-card-*` (see README). Escape or a tap on the map outside it closes the card and calls `onCardClose`;
   * the selection itself stays, and picking a pin again opens the card again. Return null for an item with no card.
   */
  renderCard?: (id: string) => ReactNode;
  onCardClose?: () => void;
  /**
   * The mouse wheel (and a trackpad's scroll and pinch) over the map zooms it around the pointer, also on a page that
   * scrolls. MapKit itself leaves the wheel to the page whenever the page can scroll. Off by default. Use it where the
   * map sits beside a list that scrolls on its own, so the page still scrolls everywhere but over the map.
   */
  wheelZoom?: boolean;
  /**
   * On a touch screen one finger scrolls the page over the map and two fingers move and zoom the map, with a short
   * hint when one finger tries. MapKit itself takes every touch on the map, so a map inside a scrolling page traps the
   * scroll. Off by default. A tap still picks a pin or a group.
   */
  twoFingerPan?: boolean;
  /** The hint shown when one finger drags over a `twoFingerPan` map. Default "Use two fingers to move the map". */
  twoFingerHint?: string;
  onPick: (group: string | null) => void;
  /** Distinct host groups sharing one published location. */
  onPickGroups?: (groups: readonly string[]) => void;
  onHover?: (id: string | null) => void;
  /**
   * The pointer entered a group marker: the ids of the items it holds, or null when it left. Lets the host highlight
   * their cards. A hovered item inside a group (`hoveredId`) highlights that group in turn.
   */
  onHoverGroup?: (ids: readonly string[] | null) => void;
  onSettle?: (bbox: string, camera: Camera) => void;
};
