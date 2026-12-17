# @djangocfg/widget-catalog-map

Apple Maps (MapKit JS 6) for catalogues and itineraries:

- **Catalogue search:** pins grouped by density, the visible-area search, a drawn search boundary, a listing card and
  unit list. In production on property portals since 2026-12-14.
- **Itineraries:** numbered pins that never group (`cluster={false}`) joined by a route line (`route`).
- **A card beside the selected pin** (`renderCard`), with content from the host, for both.
- **`LocationMap`** for one place.

The host supplies display markers, a camera and callbacks for selection and settled bounds. Marker IDs identify a pin
within a response; the group key resolves a click to a published catalogue cell. A token comes hand-issued for one
origin (`scripts/mapkit-token.mjs`) or signed per origin by django-cfg (see Tokens). `@djangocfg/widget-map`
(MapLibre) stays for its current users.

## Tokens

MapKit JS needs a token bound to the page's origin. Pass one of:

- `tokenUrl="/cfg/maps/apple/token/"`: django-cfg signs a short-lived token for the request's `Origin` when it is on
  the project's allow-list (`DjangoConfig(apple_maps=AppleMapsConfig(...))`, see the django-cfg docs, Maps). MapKit
  asks again whenever it needs a new one, so a new site, preview or `localhost` needs one config line and no trip to
  Apple. The endpoint answers 404 while the project has no key configured.
- `token="…"`: a hand-issued token for the origin. It wins over `tokenUrl`.

A project with no django-cfg backend signs hand-issued tokens itself, one per origin (a `localhost` port and each
production domain), with `scripts/mapkit-token.mjs` in this package's source: `node scripts/mapkit-token.mjs --key
<file.p8> --key-id <ID> --team-id <ID> --origin https://example.com [--days 365]`. It prints the token only; the key
never leaves the machine it runs on. Sign a new token before `--days` runs out.

Neither: the map shows its unavailable state beside a working results list; single-place maps drop out and keep their
text. In Storybook set `VITE_APPLE_MAPS_TOKEN` (or `VITE_APPLE_MAPS_TOKEN_URL`) and open
**Widgets → Catalog Map**. The missing-token stories work offline.

## Embed

Depend on `@djangocfg/widget-catalog-map`; a Next.js host built with `createNextConfig` transpiles it already (it ships
source). Import `CatalogMap` and its public types from the package root and give the parent a height. For a list or a
mobile preview, `@djangocfg/widget-catalog-map/card` exports `CatalogMapListingCard`; the host passes its formatted
price, facts, localised action label and callbacks. Both components can be used independently. The card's CSS classes
start with `catalog-map-`.

Pass a new `navigation` command when a buyer chooses a place. The object's identity is the command: keep it in state or `useMemo` and replace it only to move the camera. An inline literal (`navigation={{ markerIds }}`) is a new command on every render and pulls the camera back after each pick or pan. An explicit `{ latitude, longitude, zoom }` restores a saved camera. A command such as `{ markerIds: districtPinIds, maxZoom: 14 }` frames the current district on the available canvas. The IDs refer to the current marker response. An empty match keeps the camera where it is. Supply a known area centre for an unfed district. Use the same document-wide MapKit token (or token URL) and language across mounted maps.

`onPick` returns a group key or null. Resolve a group with multiple homes to a choice in the list. Use the chosen home's marker ID for `activeId` and use `hoveredId` for transient highlighting. `onSettle` supplies west,south,east,north and the camera. `onAvailabilityChange` lets a mobile host expose the same results when the SDK is unavailable.

## Marker look

Pins and group markers are pills drawn by the widget. Set these CSS variables on any ancestor of the map to theme
them; each falls back to the default shown.

| Variable | Default | Applies to |
|---|---|---|
| `--catalog-map-pin-background` | `#176479` | pin |
| `--catalog-map-pin-color` | `white` | pin text |
| `--catalog-map-pin-border` | `white` | pin outline (1 px) |
| `--catalog-map-pin-active-background` | `#91351a` | hovered or selected pin |
| `--catalog-map-pin-active-color`, `--catalog-map-pin-active-border` | the pin's | hovered or selected pin |
| `--catalog-map-cluster-background`, `-color`, `-border` | the pin's | group marker |
| `--catalog-map-pin-padding` | `4px 8px` | both |
| `--catalog-map-pin-radius` | `16px` | both |
| `--catalog-map-pin-font` | `600 13px system-ui` | both |
| `--catalog-map-pin-shadow` | `none` | both |
| `--catalog-map-pin-size` | none | both: fixed height and minimum width, for round pins |
| `--catalog-map-pin-border-width` | `1px` | both |

The elements carry `catalog-map-pin` and `catalog-map-cluster`, plus `data-active` when highlighted. A hovered item
(`hoveredId`) lights up where it is shown: its own pin, or the whole group it sits in, which stays whole so nothing on
the map moves; style that group with `--catalog-map-cluster-active-background`, `-color` and `-border` (default: the
highlighted pin's). `onHoverGroup(ids)` reports the items of a group under the pointer, so the host can highlight their
cards. The selected item (`activeId`) still leaves its group and shows on its own. Word a group's
label with `clusterLabel`, e.g. ``clusterLabel={(n) => `${n} homes`}``; the default is the bare number.

## Group areas

Pass `groupAreas` to draw a dashed ring around each group of nearby pins, marking the area its items lie in. The ring
holds every item of the group with some room to spare, is never smaller than the group marker, and follows the groups
as the camera moves. The group's label sits on the top of its ring, leaving the middle clear for the base map's place
names. Use it when published locations are approximate. The density cells of inventories over 1,000
items get no ring. Theme the ring with these variables; MapKit draws it, so they are read when the ring is drawn.

| Variable | Default | Applies to |
|---|---|---|
| `--catalog-map-area-stroke` | `#176479` | ring line |
| `--catalog-map-area-fill` | none | ring fill |
| `--catalog-map-area-width` | `1.5` | ring line width in pixels |

## Itineraries

For a short list whose items must each stay visible, such as the numbered stops of a trip, pass `cluster={false}`: no
pin joins a group at any zoom. `route={ids}` draws a line through those pins in the order given (ids with no marker
are skipped). Number the stops through `label` ("1", "2", ...) and make them circles with `--catalog-map-pin-size: 30px`,
`--catalog-map-pin-padding: 0` and `--catalog-map-pin-radius: 50%`, and pass `pinAnchor="center"` so each circle sits on
its point and the route runs through the circles' middles. Legs are straight; `routeCurve` (for example 0.2) bows each
one into an arc.
The selected stop is `activeId`; a tap on a pin reports its `group` through `onPick`, so give each stop its own id as
`group`. Story: **Widgets → Catalog Map → Itinerary**.

| Variable | Default | Applies to |
|---|---|---|
| `--catalog-map-route-stroke` | `#176479` | route line |
| `--catalog-map-route-width` | `3` | route line width in pixels |

## A card beside the selected pin

`renderCard={(id) => <YourCard id={id} />}` draws the host's card for the selected item (`activeId`) over the map,
next to its pin: above it, or below when there is no room, kept inside the map, following the pin while the camera
moves. The host renders the content; the widget gives the frame. Escape or a tap on the map outside the card closes it
and calls `onCardClose`; the selection stays, and picking a pin again opens the card again. Return null for an item
that has no card. Useful where the list beside the map may be off screen, as on a phone.

| Variable | Default | Applies to |
|---|---|---|
| `--catalog-map-card-width` | `min(280px, 100% - 16px)` | card |
| `--catalog-map-card-background` | `#ffffff` | card |
| `--catalog-map-card-color` | `#1d2321` | card text |
| `--catalog-map-card-font` | `14px/1.4 system-ui` | card text |
| `--catalog-map-card-radius` | `12px` | card |
| `--catalog-map-card-shadow` | `0 8px 28px rgba(16, 24, 22, 0.2)` | card |

## Resizing

The map fills its parent. When the host resizes it, for example a map column that collapses with an animated width,
the map keeps its centre and zoom level and reports the new viewport through `onSettle` once the size stops changing.
Keep the map mounted while collapsed (zero width, `inert`) and it opens again where it was, without reloading MapKit.

## Map inside a scrolling page

MapKit leaves the mouse wheel to the page whenever the page can scroll, so a map beside a long list never zooms with the
wheel; on a touch screen it takes every touch on the map, so a map inside a scrolling page traps the scroll. Two props
fix this where the map sits in a page that scrolls:

- `wheelZoom`: the wheel (and a trackpad's scroll or pinch) over the map zooms it around the pointer. The page still
  scrolls everywhere else.
- `twoFingerPan`: on a touch screen one finger scrolls the page over the map and two fingers move and zoom it. A drag
  with one finger shows `twoFingerHint` (default "Use two fingers to move the map") over the map while the finger is
  down; style it with `--catalog-map-hint-color` and `--catalog-map-hint-background`. A tap still picks a pin or a group.

Both are off by default. Leave them off for a map that fills the screen.

## Apartments in a development

Use `CatalogMapUnitList` from `@djangocfg/widget-catalog-map/card` when the catalogue identifies several apartments in one development. Supply its project name, subtitle and one row per stable listing ID. The host formats the unit label, price and facts in the local currency and measurement system. Omit unavailable facts. Each row opens its dossier directly. `onOpen(id, trigger)` supplies the originating button for restoring focus on Back. Bind `onHighlight` to the map hover state and `activeId` to the selected listing. Keep the map mounted and pass `focusOnSelection={false}` while comparing apartments at the same point.

A portal can pass `hrefForUnit` to render each row as a property link. A normal click opens the in-panel detail through `onOpen`. Modified clicks and copying the link use the dossier URL. Price and facts accept React content, so the consuming app can apply its own currency, rental period and area preferences.

## Search the visible area

The optional `useCatalogMapAreaSearch()` hook accepts the map's `onSettle` callback and exposes `appliedBbox` for a catalogue query. Combine it with the host's current filters. Bind the manual search button to `apply` when `canApply` is true, and the follow checkbox to `follow` and `setFollow`. Enabling follow applies the current viewport immediately. Disabling it keeps the last applied box. `clear()` restores the full filtered catalogue and keeps the current camera. `reset()` also forgets the last reported viewport when the map becomes unavailable. The example starts with island-wide results and the camera already over Ubud. Applying the viewport includes only homes with published coordinates inside it. Change bedrooms or district independently. The host can use the same hook with a remote catalogue by keying reads on the applied box and active inventory filters.

## Several projects at one location

Pass `onPickGroups(keys)` when the host can offer a choice of projects. The widget calls it when a buyer selects a cluster with distinct group keys at exactly the same published coordinates. Each key comes from the host's markers. Resolve it against the current inventory, show its project name and available homes, then pass the chosen listing ID to `activeId`. A single group still uses `onPick`. Clusters at neighbouring locations retain their zoom interaction. Existing consumers can omit the new callback.

## Recovering from a map outage

Keep the catalogue host mounted while MapKit starts or retries. When the SDK fails, the map shows **Retry map**. A host that hides the canvas on a phone can expose the same action beside its list using the optional second argument of `onAvailabilityChange(available, retry)`. An absent token reports `false` without a retry action. Successful recovery reports `true`. Keep the selected listing, market filters and open dossier in the host. The market example clears the applied map bounds on failure and keeps the phone in list view until the buyer chooses **Show map**. 

## Loading listings for a new district

The demonstrates a catalogue host handling a delayed response and a failed read. The host uses the same TanStack Query library as the portal and passes the current response's markers to the widget. Its query key includes the market, district, bedrooms and applied map bounds. Its retry action refetches that inventory query while the Apple map stays mounted.

## Drawing a search boundary Pass an open array of latitude/longitude points as `boundary.points`. During editing, provide `onAddPoint(point)` for individual corners and `onDrawStroke(points)` to replace a draft with a traced outline. The user can drag with a mouse or finger and see the outline before releasing. The dotted edge previews the closure. Tabbing to the drawing surface enables arrow keys and Enter for individual corners. In the market example, open **… → Draw boundary**. Returning to the starting point commits a valid traced loop. For separate corners or an open stroke, **Done** commits the draft. **Undo** appears after the first edit. The **Drawn area ×** control clears the active polygon. Keep committed inventory filters separate from draft and undo state in the host.

The optional `@djangocfg/widget-catalog-map/boundary` entry exports `makeSearchBoundary(points)`, which returns a closed GeoJSON Polygon or a validation message, and `boundaryContains(polygon, point)`, which includes an edge hit. This pilot supports one simple local ring of 3–64 distinct vertices spanning less than 180 degrees of longitude. The host combines the committed geometry with existing inventory filters and the applied viewport. Enable drawing only when the host can apply the polygon across its full search. [Apple MapKit polygon overlay](https://developer.apple.com/documentation/mapkitjs/polygonoverlay)
