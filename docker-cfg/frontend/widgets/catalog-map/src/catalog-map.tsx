"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  Annotation,
  MapKit,
  MapEvent,
  Overlay,
  Map as AppleMap,
  MapAnnotationSelectionEvent,
} from "@apple/mapkit-loader";
import type {
  Camera,
  CatalogMapNavigation,
  CatalogMapProps,
  CatalogMapPoint,
  CatalogMarker,
} from "./types";
import { BoundaryEditor } from "./boundary-editor";
import { initMapKitWithTokenUrl } from "./token";
import { maxBoundaryPoints } from "./types";
import { clusterText, paintMarker } from "./marker-style";
import {
  cameraZoom,
  resolveNavigation,
  wheelPixels,
  worldPerPixel,
  zoomRectAround,
} from "./camera";
import { groupArea, metersPerPixel } from "./group-area";
import { installTwoFingerPan } from "./two-finger";
import { curvedPath, routePath } from "./route";
import { PinCard } from "./pin-card";

import {
  coincidentGroups,
  projectMarkers,
  visibleMarkers,
  type DisplayMarker,
  type Viewport,
} from "./density";

type Session = {
  sdk: MapKit;
  map: AppleMap;
  node: HTMLDivElement;
  /** Redraw the group rings once MapKit has placed its groups. */
  syncAreas: () => void;
  /** The group MapKit shows a pin in now, if any. */
  groupOf: (pin: Annotation) => Annotation | null;
};


/** The pins a group stands for, as `annotationForCluster` recorded them. */
function membersOf(cluster: Annotation): readonly Annotation[] {
  return (cluster.data as { members?: Annotation[] } | undefined)?.members ?? [];
}

/**
 * How far, in pixels, a group's element sits from its coordinate on the current camera; null when it is not laid out
 * there (hidden, or left behind at an old position).
 */
function placement(map: AppleMap, annotation: Annotation): number | null {
  const box = annotation.element?.getBoundingClientRect();
  if (!box?.width) return null;
  const point = map.convertCoordinateToPointOnPage(annotation.coordinate);
  const offset = annotation.anchorOffset;
  // MapKit draws the element's bottom centre at the coordinate, moved AGAINST its anchor offset (measured).
  const dx = point.x - offset.x - window.scrollX - (box.left + box.right) / 2;
  const dy =
    point.y - offset.y - box.height / 2 - window.scrollY - (box.top + box.bottom) / 2;
  const error = Math.hypot(dx, dy);
  if (error > box.width / 2 + box.height) return null;
  // Leftover groups near the same spot lie under the one MapKit shows, so the shown one is the element on top at
  // its centre. Off screen nothing is on top; placement has to do.
  const x = (box.left + box.right) / 2;
  const y = (box.top + box.bottom) / 2;
  if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight)
    return error;
  const top = document.elementFromPoint(x, y);
  return top && annotation.element?.contains(top) ? error : null;
}

/** Groups remembered for rings; MapKit may show an old group object again, so a few hundred are kept. */
const maxTrackedGroups = 300;

/** Smallest ring radius on screen, so a group at one place is still circled around its marker. */
const minAreaPixels = 36;

function areaStyle(sdk: MapKit, node: HTMLElement) {
  const css = getComputedStyle(node);
  const read = (name: string) => css.getPropertyValue(name).trim();
  const fill = read("--catalog-map-area-fill");
  const width = Number.parseFloat(read("--catalog-map-area-width"));
  return new sdk.Style({
    strokeColor: read("--catalog-map-area-stroke") || "#176479",
    strokeOpacity: 0.9,
    fillColor: fill && fill !== "none" ? fill : "#000000",
    fillOpacity: fill && fill !== "none" ? 1 : 0,
    lineWidth: Number.isFinite(width) ? width : 1.5,
    lineDash: [6, 5],
  });
}

function cameraRect(sdk: MapKit, node: HTMLElement, camera: Camera) {
  const center = new sdk.Coordinate(
    camera.latitude,
    camera.longitude,
  ).toMapPoint();
  const scale = worldPerPixel(camera.zoom);
  const width = Math.max(1, node.clientWidth) * scale;
  const height = Math.max(1, node.clientHeight) * scale;
  return new sdk.MapRect(
    center.x - width / 2,
    center.y - height / 2,
    width,
    height,
  );
}

export function CatalogMap(props: CatalogMapProps) {
  const host = useRef<HTMLDivElement>(null);
  const current = useRef(props);
  useEffect(() => {
    current.current = props;
  }, [props]);
  const [session, setSession] = useState<Session | null>(null);
  const [failure, setFailure] = useState<{
    token: string;
    locale?: string;
  } | null>(null);
  const retry = useCallback(() => setFailure(null), []);
  const [touchHint, setTouchHint] = useState(false);
  // The selected item whose card the user closed; picking a pin opens it again.
  const [closedCard, setClosedCard] = useState<string | null>(null);
  const closedCardRef = useRef(closedCard);
  closedCardRef.current = closedCard;
  const closeCard = useCallback(() => {
    const id = current.current.activeId;
    // Nothing to close (no card, or already closed): no second onCardClose for every later tap on the map.
    if (!id || !current.current.renderCard || closedCardRef.current === id) return;
    setClosedCard(id);
    current.current.onCardClose?.();
  }, []);
  const cardHandlers = useRef({ close: closeCard, open: () => setClosedCard(null) });
  const annotations = useRef(new Map<string, Annotation>());
  // Bumped when a map created hidden first gets a size, so its markers are built again at their real size.
  const [markerEpoch, setMarkerEpoch] = useState(0);
  const {
    token: fixedToken,
    tokenUrl,
    locale,
    markers,
    activeId,
    hoveredId,
    navigation,
    focusZoom,
    focusOnSelection = true,
  } = props;
  // A hand-issued token wins; otherwise the token URL (django-cfg signs one per origin). Either one names the
  // credential the failure state belongs to.
  const token = fixedToken || tokenUrl || "";

  const failed = failure?.token === token && failure.locale === locale;

  useEffect(() => {
    if (token && failed) current.current.onAvailabilityChange?.(false, retry);
    else if (!token) current.current.onAvailabilityChange?.(false);
    else if (session) current.current.onAvailabilityChange?.(true);
  }, [token, failed, retry, session]);

  const projected = useMemo(
    () => (markers.length > 1000 ? projectMarkers(markers) : null),
    [markers],
  );
  const [view, setView] = useState<Viewport | null>(null);
  const display = useMemo(
    () =>
      projected
        ? view
          ? visibleMarkers(projected, view, hoveredId ?? activeId)
          : []
        : markers,
    [projected, view, hoveredId, activeId, markers],
  );

  useEffect(() => {
    const node = host.current;
    if (!node || !token || failed) return;
    let disposed = false;
    let map: AppleMap | undefined;
    let sdk: MapKit | undefined;
    let lastCamera: Camera | null = null;
    let resizes: ResizeObserver | undefined;
    let resizing = 0;
    let removeWheel: (() => void) | undefined;
    // Groups MapKit drew, and the dashed rings around the ones still on the map.
    const clusters = new Set<Annotation>();
    let rings: Overlay[] = [];
    let frame = 0;
    let retry = 0;
    let retries = 0;
    let overlaysReady = false;
    // While MapKit is still placing groups (a camera animation), look again a few times.
    const retryAreas = () => {
      if (retries >= 8) return;
      retries += 1;
      window.clearTimeout(retry);
      retry = window.setTimeout(drawSoon, 120);
    };
    const drawSoon = () => {
      if (frame || disposed) return;
      frame = window.setTimeout(() => {
        frame = 0;
        void drawAreas().catch(() => {});
      });
    };
    const syncAreas = () => {
      retries = 0;
      drawSoon();
    };
    const drawAreas = async () => {
      const instance = map;
      if (!instance || !sdk || disposed) return;
      if (!current.current.groupAreas) {
        // Off (the default): no rings and nothing to look at again. Groups stay remembered (cheap), so turning
        // the rings on while the map is open draws them at once.
        for (const cluster of clusters)
          if (cluster.anchorOffset.x || cluster.anchorOffset.y)
            cluster.anchorOffset = new DOMPoint(0, 0);
        if (rings.length) instance.removeOverlays(rings);
        rings = [];
        return;
      }
      // MapKit leaves groups it no longer shows in the page and may show the same group object again later, so no
      // group is forgotten while its map lives. A group is drawn while its element sits at its coordinate; when two
      // such groups share a pin (one is a leftover near the same spot), the better placed one wins. A group out of
      // place may still be moving there, so the map is looked at again shortly.
      const placedNow: { cluster: Annotation; error: number }[] = [];
      const unplaced: Annotation[] = [];
      for (const cluster of clusters) {
        // MapKit may take a shown group's element off the page for a moment, so that is no sign it is gone.
        if (cluster.map !== instance) {
          clusters.delete(cluster);
          continue;
        }
        const error = placement(instance, cluster);
        if (error === null) unplaced.push(cluster);
        else placedNow.push({ cluster, error });
      }
      placedNow.sort((a, b) => a.error - b.error);
      const claimed = new Set<Annotation>();
      const live: Annotation[] = [];
      for (const { cluster } of placedNow) {
        const members = membersOf(cluster);
        if (members.some((member) => claimed.has(member))) continue;
        members.forEach((member) => claimed.add(member));
        live.push(cluster);
      }
      // A group out of place may still be moving in; the retries are bounded.
      if (unplaced.length) retryAreas();
      const wanted = live.length > 0;
      if (wanted && !overlaysReady) {
        if (!sdk.load) return;
        await sdk.load(["overlays"]);
        overlaysReady = true;
        if (disposed || map !== instance) return;
      }
      if (rings.length) instance.removeOverlays(rings);
      rings = [];
      if (!wanted) return;
      const style = areaStyle(sdk, node);
      const pixel = metersPerPixel(
        instance.visibleMapRect.size.width,
        node.clientWidth,
        instance.center.latitude,
      );
      for (const cluster of live) {
        const area = groupArea(
          membersOf(cluster).map((member) => member.coordinate),
          pixel * minAreaPixels,
        );
        if (!area) continue;
        const centre = new sdk.Coordinate(area.latitude, area.longitude);
        rings.push(
          new sdk.CircleOverlay(centre, area.radius, { style, enabled: false }),
        );
        // The group's label sits on the top of its ring, leaving the middle (where the base map names the place)
        // clear. MapKit draws the element's bottom centre at the coordinate moved against the anchor offset, so the
        // offset is the way from the ring's top point back to the coordinate, less half the label.
        const at = instance.convertCoordinateToPointOnPage(cluster.coordinate);
        const middle = instance.convertCoordinateToPointOnPage(centre);
        const radius =
          area.radius /
          metersPerPixel(
            instance.visibleMapRect.size.width,
            node.clientWidth,
            area.latitude,
          );
        const height = cluster.element?.getBoundingClientRect().height ?? 0;
        cluster.anchorOffset = new DOMPoint(
          at.x - middle.x,
          at.y - (middle.y - radius) - height / 2,
        );
      }
      if (rings.length) instance.addOverlays(rings);
    };
    const fail = () => {
      if (!disposed) setFailure({ token, locale });
    };
    const timeout = window.setTimeout(fail, 15000);
    const start = async () => {
      const { load, renderHTMLAttributes } =
        await import("@apple/mapkit-loader");
      if (disposed) return;
      const options = fixedToken
        ? { token: fixedToken, language: locale ?? "en", libraries: ["map", "annotations"] }
        : { language: locale ?? "en", libraries: ["map", "annotations"] };
      const loading = load(options);
      // Loader 1.0 reuses its script after a failed fetch. Remove only the failed
      // element so another attempt can fetch it without disturbing other maps.
      const callback = renderHTMLAttributes(options)["data-callback"];
      const script = document.head.querySelector<HTMLScriptElement>(
        `script[data-callback="${callback}"]`,
      );
      try {
        sdk = await loading;
      } catch (error) {
        if (!("mapkit" in window)) script?.remove();
        throw error;
      }
      if (disposed) return;
      // A map with a hand-issued token on the same page already authorised the shared SDK through the
      // script's data-token; initialising again would replace that token.
      if (!fixedToken && tokenUrl) {
        initMapKitWithTokenUrl(sdk, tokenUrl, locale ?? "en", fail, Boolean(script?.dataset.token));
      }
      sdk.addEventListener("error", fail);
      const instance = new sdk.Map(node, {
        visibleMapRect: cameraRect(
          sdk,
          node,
          resolveNavigation(
            current.current.navigation ?? current.current.initialCamera,
            current.current.markers,
            node.clientWidth,
            node.clientHeight,
          ) ?? current.current.initialCamera,
        ),
        isRotationEnabled: false,
        showsZoomControl: true,
        selectableMapFeatures: [],
        // A group is drawn like a pin, labelled by the host, in place of MapKit's default marker. Its members
        // travel in `data` as well, in case MapKit keeps them only on its own cluster object.
        annotationForCluster(cluster) {
          const members = cluster.memberAnnotations;
          const weight = members.reduce(
            (sum, member) => sum + (member.data as CatalogMarker).count,
            0,
          );
          const text = clusterText(weight, current.current.clusterLabel);
          const ids = members.map((member) => (member.data as CatalogMarker).id);
          const group = new sdk!.Annotation(
            cluster.coordinate,
            () => {
              const chip = document.createElement("span");
              chip.textContent = text;
              const hovered = current.current.hoveredId;
              paintMarker(chip, "cluster", !!hovered && ids.includes(hovered));
              chip.addEventListener("pointerenter", () =>
                current.current.onHoverGroup?.(ids),
              );
              chip.addEventListener("pointerleave", () =>
                current.current.onHoverGroup?.(null),
              );
              return chip;
            },
            {
              title: text,
              accessibilityLabel: text,
              data: { members },
              calloutEnabled: false,
            },
          );
          clusters.add(group);
          // Oldest first: past a long session of zooming, forget the oldest leftovers.
          if (clusters.size > maxTrackedGroups)
            clusters.delete(clusters.values().next().value!);
          if (current.current.groupAreas) syncAreas();
          return group;
        },
      });
      map = instance;
      const report = () => {
        const region = instance.region;
        const center = region.center;
        const span = region.span;
        const bbox = [
          center.longitude - span.longitudeDelta / 2,
          center.latitude - span.latitudeDelta / 2,
          center.longitude + span.longitudeDelta / 2,
          center.latitude + span.latitudeDelta / 2,
        ];
        const zoom = cameraZoom(
          node.clientWidth,
          instance.visibleMapRect.size.width,
        );
        // Mid-resize (an animated column) the box is not the one the visitor will look at: report once it settles.
        if (
          resizing ||
          !Number.isFinite(zoom) ||
          !node.clientWidth ||
          !node.clientHeight
        )
          return;
        lastCamera = {
          latitude: instance.center.latitude,
          longitude: instance.center.longitude,
          zoom,
        };
        const { origin, size } = instance.visibleMapRect;
        setView({
          x: origin.x,
          y: origin.y,
          width: size.width,
          height: size.height,
          zoom,
        });
        current.current.onSettle?.(
          bbox.map((n) => Number(n.toFixed(5))).join(","),
          {
            latitude: instance.center.latitude,
            longitude: instance.center.longitude,
            zoom,
          },
        );
      };
      instance.addEventListener("region-change-end", report);
      instance.addEventListener("region-change-end", syncAreas);
      instance.addEventListener("single-tap", (event: Event) => {
        if (
          current.current.boundary?.onDrawStroke &&
          current.current.boundary.onAddPoint
        )
          return;
        const add = current.current.boundary?.onAddPoint;
        if (add) {
          const { latitude, longitude } =
            instance.convertPointOnPageToCoordinate(
              (event as MapEvent).pointOnPage,
            );
          add({ latitude, longitude });
        } else {
          cardHandlers.current.close();
          current.current.onPick(null);
        }
      });
      instance.addEventListener("select", (event: Event) => {
        const annotation = (event as MapAnnotationSelectionEvent).annotation;
        if (!annotation) return;
        cardHandlers.current.open();
        if (
          current.current.boundary?.onDrawStroke &&
          current.current.boundary.onAddPoint
        ) {
          instance.selectedAnnotation = null;
          return;
        }
        const add = current.current.boundary?.onAddPoint;
        if (add) {
          const { latitude, longitude } = annotation.coordinate;
          add({ latitude, longitude });
          instance.selectedAnnotation = null;
          return;
        }
        const members = annotation.memberAnnotations?.length
          ? annotation.memberAnnotations
          : (annotation.data as { members?: Annotation[] } | undefined)?.members;
        const first = (members?.[0] ?? annotation).data as DisplayMarker;
        const { onPickGroups, markers } = current.current;
        const groups = onPickGroups
          ? coincidentGroups(
              members?.length
                ? members.map((member) => member.data as DisplayMarker)
                : [first],
              markers,
            )
          : [];
        if (onPickGroups && groups.length) {
          onPickGroups(groups);
        } else if (first.bucket && !first.group) {
          instance.visibleMapRect = cameraRect(sdk!, node, {
            latitude: first.latitude,
            longitude: first.longitude,
            zoom:
              cameraZoom(node.clientWidth, instance.visibleMapRect.size.width) +
              2,
          });
        } else if (
          members?.length &&
          members.some(
            (a: Annotation) => (a.data as CatalogMarker).group !== first.group,
          )
        ) {
          instance.showItems(members);
        } else if (first.group) current.current.onPick(first.group);
        queueMicrotask(() => {
          if (!disposed && instance.selectedAnnotation === annotation)
            instance.selectedAnnotation = null;
        });
      });
      window.clearTimeout(timeout);
      // The shown group holding a pin: MapKit keeps old group objects around, so the one laid out at its place wins.
      const groupOf = (pin: Annotation) => {
        let best: Annotation | null = null;
        let bestError = Infinity;
        for (const cluster of clusters) {
          if (cluster.map !== instance || !membersOf(cluster).includes(pin)) continue;
          const error = placement(instance, cluster);
          if (error !== null && error < bestError) {
            best = cluster;
            bestError = error;
          }
        }
        return best;
      };
      setSession({ sdk, map: instance, node, syncAreas, groupOf });
      report();
      // The host may resize the map (a collapsible column, a sticky panel). Keep the centre and zoom level, so the
      // map shows more or less around the same place, and redraw the rings. A hidden map (no width) keeps the last
      // camera for when it opens again.
      const startedHidden = !node.clientWidth || !node.clientHeight;
      resizes = new ResizeObserver(() => {
        // A map created hidden (no size, e.g. display:none on a phone) has never had a real camera: open it where
        // the host asked the first time it gets a size.
        if (!lastCamera && node.clientWidth && node.clientHeight) {
          // MapKit measured the markers while the map had no size and keeps those sizes: build them again.
          if (startedHidden) {
            instance.removeAnnotations(instance.annotations);
            annotations.current.clear();
            clusters.clear();
            setMarkerEpoch((epoch) => epoch + 1);
          }
          const { navigation, initialCamera, markers } = current.current;
          lastCamera =
            resolveNavigation(
              navigation ?? initialCamera,
              markers,
              node.clientWidth,
              node.clientHeight,
            ) ?? initialCamera;
        }
        window.clearTimeout(resizing);
        resizing = window.setTimeout(() => {
          resizing = 0;
          if (disposed) return;
          if (lastCamera && node.clientWidth && node.clientHeight)
            instance.visibleMapRect = cameraRect(sdk!, node, lastCamera);
          report();
          syncAreas();
        }, 150);
        if (!lastCamera || !node.clientWidth || !node.clientHeight) return;
        instance.visibleMapRect = cameraRect(sdk!, node, lastCamera);
      });
      resizes.observe(node);
      // MapKit leaves the wheel to the page whenever the page can scroll. When the host asks, the wheel over the map
      // zooms it around the pointer instead (a trackpad pinch arrives as a wheel event with ctrlKey).
      const onWheel = (event: WheelEvent) => {
        if (!current.current.wheelZoom || !node.clientWidth) return;
        event.preventDefault();
        const box = node.getBoundingClientRect();
        const pixels = wheelPixels(event.deltaY, event.deltaMode, box.height);
        const factor = 2 ** (pixels * (event.ctrlKey ? 0.01 : 0.002));
        const { origin, size } = instance.visibleMapRect;
        const next = zoomRectAround(
          { x: origin.x, y: origin.y, width: size.width, height: size.height },
          factor,
          (event.clientX - box.left) / box.width,
          (event.clientY - box.top) / box.height,
          worldPerPixel(20) * node.clientWidth,
        );
        instance.visibleMapRect = new sdk!.MapRect(
          next.x,
          next.y,
          next.width,
          next.height,
        );
      };
      node.addEventListener("wheel", onWheel, { passive: false });
      removeWheel = () => node.removeEventListener("wheel", onWheel);
    };
    void start().catch(fail);
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      window.clearTimeout(frame);
      window.clearTimeout(retry);
      sdk?.removeEventListener("error", fail);
      resizes?.disconnect();
      removeWheel?.();
      window.clearTimeout(resizing);
      map?.destroy();
      setSession(null);
    };
  }, [token, fixedToken, tokenUrl, locale, failed]);

  useEffect(() => {
    if (!session) return;
    const entries = annotations.current;
    const next = new Set<string>();
    const removed: Annotation[] = [];
    const added: Annotation[] = [];
    for (const marker of display as readonly DisplayMarker[]) {
      const key = marker.bucket ? "bucket:" + marker.id : "pin:" + marker.id;
      next.add(key);
      const old = entries.get(key);
      if (old) {
        const prev = old.data as DisplayMarker;
        if (
          prev === marker ||
          (prev.spansLocations === marker.spansLocations &&
            prev.group === marker.group &&
            prev.label === marker.label &&
            prev.count === marker.count &&
            prev.latitude === marker.latitude &&
            prev.longitude === marker.longitude)
        )
          continue;
        removed.push(old);
      }
      const pin = new session.sdk.Annotation(
        new session.sdk.Coordinate(marker.latitude, marker.longitude),
        () => {
          const chip = document.createElement("span");
          chip.textContent = marker.bucket
            ? clusterText(marker.count, current.current.clusterLabel)
            : marker.label || "•";
          const highlighted =
            current.current.hoveredId ?? current.current.activeId;
          paintMarker(
            chip,
            marker.bucket ? "cluster" : "pin",
            !marker.bucket && highlighted === marker.id,
          );
          if (!marker.bucket)
            chip.addEventListener("pointerenter", () =>
              current.current.onHover?.(marker.id),
            );
          chip.addEventListener("pointerleave", () =>
            current.current.onHover?.(null),
          );
          return chip;
        },
        {
          title: marker.label,
          accessibilityLabel: marker.label || marker.group,
          data: marker,
          clusteringIdentifier:
            marker.bucket || current.current.cluster === false
              ? null
              : "catalog",
          calloutEnabled: false,
        },
      );
      entries.set(key, pin);
      added.push(pin);
    }
    for (const [key, pin] of entries) {
      if (!next.has(key)) {
        removed.push(pin);
        entries.delete(key);
      }
    }
    if (removed.length) session.map.removeAnnotations(removed);
    if (added.length) session.map.addAnnotations(added);
    session.syncAreas();
    if (current.current.pinAnchor === "center") {
      // Centre round pins on their point once MapKit has laid them out (it puts the bottom edge there).
      const frame = requestAnimationFrame(() => {
        for (const [key, pin] of entries) {
          const height = key.startsWith("pin:") ? pin.element?.offsetHeight : 0;
          if (height) pin.anchorOffset = new DOMPoint(0, -height / 2);
        }
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [session, display, markerEpoch]);

  const { groupAreas, cluster } = props;
  useEffect(() => {
    session?.syncAreas();
  }, [session, groupAreas]);

  // Grouping can be switched off after the pins exist; the active pin stays out of its group either way.
  useEffect(() => {
    if (!session) return;
    const activeKey = "pin:" + (current.current.activeId ?? "");
    for (const [key, pin] of annotations.current) {
      if (!key.startsWith("pin:") || key === activeKey) continue;
      pin.clusteringIdentifier = cluster === false ? null : "catalog";
    }
  }, [session, cluster, display]);

  useEffect(() => {
    const entries = annotations.current;
    return () => entries.clear();
  }, [session]);

  // The selected item leaves its group, so it shows on its own.
  useEffect(() => {
    const pin = annotations.current.get("pin:" + (activeId ?? ""));
    if (!pin) return;
    pin.clusteringIdentifier = null;
    if (pin.element) paintMarker(pin.element, "pin", true);
    return () => {
      pin.clusteringIdentifier =
        current.current.cluster === false ? null : "catalog";
      if (pin.element) paintMarker(pin.element, "pin");
    };
  }, [activeId, session, display]);

  // A hovered item lights up where it is shown: its own pin, or the whole group it is in. The group stays whole, so
  // nothing on the map moves while the pointer runs down a list.
  useEffect(() => {
    if (!session || !hoveredId) return;
    const pin = annotations.current.get("pin:" + hoveredId);
    if (!pin) return;
    const group =
      hoveredId !== activeId && placement(session.map, pin) === null
        ? session.groupOf(pin)
        : null;
    const target = group ?? pin;
    const kind = group ? "cluster" : "pin";
    if (target.element) paintMarker(target.element, kind, true);
    return () => {
      if (target.element)
        paintMarker(target.element, kind, !group && current.current.activeId === hoveredId);
    };
  }, [hoveredId, activeId, session, display]);

  // A route: one line through the given pins, in order, under the pins.
  const routeKey = JSON.stringify(
    curvedPath(routePath(markers, props.route ?? []), props.routeCurve ?? 0),
  );
  useEffect(() => {
    const path = JSON.parse(routeKey) as CatalogMapPoint[];
    if (!session || !path.length) return;
    let disposed = false;
    let line: Overlay | null = null;
    const { sdk, map, node } = session;
    async function draw() {
      if (!sdk.load) throw new Error("MapKit cannot load overlays.");
      await sdk.load(["overlays"]);
      if (disposed) return;
      const css = getComputedStyle(node);
      const width = Number.parseFloat(
        css.getPropertyValue("--catalog-map-route-width"),
      );
      line = new sdk.PolylineOverlay(
        path.map((p) => new sdk.Coordinate(p.latitude, p.longitude)),
        {
          enabled: false,
          style: new sdk.Style({
            strokeColor:
              css.getPropertyValue("--catalog-map-route-stroke").trim() ||
              "#176479",
            strokeOpacity: 0.85,
            lineWidth: Number.isFinite(width) ? width : 3,
            lineJoin: "round",
            lineCap: "round",
          }),
        },
      );
      map.addOverlay(line);
    }
    // The route is decoration: if MapKit cannot draw it, the pins and the map stay, without the line.
    void draw().catch((error: unknown) => {
      console.warn("catalog-map: route line could not be drawn", error);
    });
    return () => {
      disposed = true;
      if (line && sdk.maps.includes(map)) map.removeOverlay(line);
    };
  }, [routeKey, session]);

  const boundaryPoints = props.boundary?.points;
  const drawing = !!props.boundary?.onAddPoint;
  const freehand = drawing && !!props.boundary?.onDrawStroke;
  useEffect(() => {
    if (freehand || !session || !boundaryPoints?.length) return;
    let disposed = false;
    const overlays: Overlay[] = [];
    const { sdk, map, node } = session;
    async function draw(points: NonNullable<typeof boundaryPoints>) {
      if (!sdk.load) throw new Error("MapKit cannot load overlays.");

      await sdk.load(["overlays"]);
      if (disposed) return;
      const coordinates = points.map(
        (p) => new sdk.Coordinate(p.latitude, p.longitude),
      );
      const style = new sdk.Style({
        strokeColor: "#165f75",
        fillColor: "#318aa0",
        fillOpacity: 0.17,
        lineWidth: 3,
        lineDash: drawing ? [5, 4] : [],
      });
      const options = { style, enabled: false };
      if (drawing) {
        const last = coordinates[coordinates.length - 1]!;
        const pixel = metersPerPixel(
          map.visibleMapRect.size.width,
          node.clientWidth,
          last.latitude,
        );
        overlays.push(
          new sdk.CircleOverlay(
            last,
            Math.max(0.1, pixel * 4),
            options,
          ),
        );
        if (coordinates.length > 1)
          overlays.push(new sdk.PolylineOverlay(coordinates, options));
      } else if (coordinates.length >= 3) {
        overlays.push(new sdk.PolygonOverlay(coordinates, options));
      }
      map.addOverlays(overlays);
    }
    void draw(boundaryPoints).catch(() => {
      if (!disposed) setFailure({ token, locale });
    });
    return () => {
      disposed = true;
      if (overlays.length && sdk.maps.includes(map))
        map.removeOverlays(overlays);
    };
  }, [boundaryPoints, drawing, freehand, session, token, locale]);

  const previous = useRef<{
    session: Session;
    navigation?: CatalogMapNavigation | null;
    activeId?: string | null;
  } | null>(null);
  useEffect(() => {
    if (!session) return;
    const last = previous.current;
    previous.current = { session, navigation, activeId };
    if (navigation && navigation !== last?.navigation) {
      const target = resolveNavigation(
        navigation,
        markers,
        session.node.clientWidth,
        session.node.clientHeight,
      );
      if (target)
        session.map.visibleMapRect = cameraRect(
          session.sdk,
          session.node,
          target,
        );
      return;
    }
    if (
      !focusOnSelection ||
      !activeId ||
      (last?.session === session && activeId === last.activeId)
    )
      return;
    const pin = markers.find((marker) => marker.id === activeId);
    if (pin)
      session.map.visibleMapRect = cameraRect(session.sdk, session.node, {
        latitude: pin.latitude,
        longitude: pin.longitude,
        zoom: Math.max(
          cameraZoom(
            session.node.clientWidth,
            session.map.visibleMapRect.size.width,
          ),
          focusZoom ?? 13,
        ),
      });
  }, [session, navigation, activeId, focusZoom, focusOnSelection, markers]);

  const twoFingerPan = Boolean(props.twoFingerPan);
  useEffect(() => {
    if (!session || !twoFingerPan) return;
    return installTwoFingerPan(session.map.element as HTMLElement, session.node, setTouchHint);
  }, [session, twoFingerPan]);

  return (
    <div style={{ position: "relative", height: "100%", width: "100%" }}>
      <div
        ref={host}
        role="region"
        aria-label="Property map"
        style={{ height: "100%", width: "100%" }}
      />
      {session &&
        !failed &&
        props.boundary?.onDrawStroke &&
        props.boundary.onAddPoint && (
          <BoundaryEditor
            map={session.map}
            node={session.node}
            points={props.boundary.points}
            add={props.boundary.onAddPoint}
            stroke={props.boundary.onDrawStroke}
            limit={maxBoundaryPoints}
          />
        )}
      {session &&
        !failed &&
        activeId &&
        activeId !== closedCard &&
        props.renderCard &&
        (() => {
          const item = markers.find((marker) => marker.id === activeId);
          const content = item ? props.renderCard(activeId) : null;
          return item && content ? (
            <PinCard
              key={activeId}
              sdk={session.sdk}
              map={session.map}
              node={session.node}
              latitude={item.latitude}
              longitude={item.longitude}
              lift={props.pinAnchor === "center" ? 18 : 36}
              drop={props.pinAnchor === "center" ? 18 : 0}
              onClose={closeCard}
            >
              {content}
            </PinCard>
          ) : null;
        })()}
      {touchHint && (
        <div
          className="catalog-map-touch-hint"
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeContent: "center",
            padding: 24,
            textAlign: "center",
            pointerEvents: "none",
            color: "var(--catalog-map-hint-color, #ffffff)",
            background: "var(--catalog-map-hint-background, rgba(0, 0, 0, 0.45))",
            font: "600 15px/1.3 system-ui, sans-serif",
          }}
        >
          {props.twoFingerHint ?? "Use two fingers to move the map"}
        </div>
      )}
      {(!session || failed || !token) && (
        <div
          role="status"
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeContent: "center",
            background: "var(--background, white)",
          }}
        >
          {!token || failed
            ? "Map unavailable. Browse properties in the results list."
            : "Loading property map…"}
          {failed && (
            <button type="button" onClick={retry}>
              Retry map
            </button>
          )}
        </div>
      )}
    </div>
  );
}
