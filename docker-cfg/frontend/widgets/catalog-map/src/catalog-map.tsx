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
  CatalogMarker,
} from "./types";
import { BoundaryEditor } from "./boundary-editor";
import { initMapKitWithTokenUrl } from "./token";
import { maxBoundaryPoints } from "./types";
import { clusterText, paintMarker } from "./marker-style";
import { cameraZoom, resolveNavigation, worldPerPixel } from "./camera";
import { groupArea, metersPerPixel } from "./group-area";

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
};

/** The pins a group stands for, as `annotationForCluster` recorded them. */
function membersOf(cluster: Annotation): readonly Annotation[] {
  return (cluster.data as { members?: Annotation[] } | undefined)?.members ?? [];
}

/** Whether a group's element is laid out at its coordinate on the current camera. */
function placed(map: AppleMap, annotation: Annotation): boolean {
  const box = annotation.element?.getBoundingClientRect();
  if (!box?.width) return false;
  const point = map.convertCoordinateToPointOnPage(annotation.coordinate);
  const x = point.x - window.scrollX;
  const y = point.y - window.scrollY;
  const slack = box.height;
  return (
    x >= box.left - slack &&
    x <= box.right + slack &&
    y >= box.top - slack &&
    y <= box.bottom + slack
  );
}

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
  const annotations = useRef(new Map<string, Annotation>());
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
    // Groups MapKit drew, and the dashed rings around the ones still on the map.
    const clusters = new Set<Annotation>();
    let rings: Overlay[] = [];
    const misses = new Map<Annotation, number>();
    let frame = 0;
    let retry = 0;
    let overlaysReady = false;
    const retryAreas = () => {
      window.clearTimeout(retry);
      retry = window.setTimeout(syncAreas, 120);
    };
    const syncAreas = () => {
      if (frame || disposed) return;
      frame = window.setTimeout(() => {
        frame = 0;
        void drawAreas().catch(() => {});
      });
    };
    const drawAreas = async () => {
      const instance = map;
      if (!instance || !sdk || disposed) return;
      // MapKit leaves a replaced group's element in the page and stops moving it, and keeps its `map`. A group is
      // drawn only while its element sits where its coordinate is now. A new group may not be placed yet: look again
      // shortly, and forget a group only after it has been out of place a few times.
      // MapKit's groups never share a pin, so a pin belongs to the newest group that holds it, and a group that lost
      // any pin to a newer one is gone.
      const owner = new Map<Annotation, Annotation>();
      for (const cluster of clusters)
        for (const member of membersOf(cluster)) owner.set(member, cluster);
      const live: Annotation[] = [];
      let pending = false;
      for (const cluster of clusters) {
        if (!membersOf(cluster).every((member) => owner.get(member) === cluster)) {
          clusters.delete(cluster);
          misses.delete(cluster);
        } else if (cluster.map !== instance) {
          clusters.delete(cluster);
          misses.delete(cluster);
        } else if (placed(instance, cluster)) {
          misses.delete(cluster);
          live.push(cluster);
        } else {
          const count = (misses.get(cluster) ?? 0) + 1;
          if (count >= 3) {
            clusters.delete(cluster);
            misses.delete(cluster);
          } else {
            misses.set(cluster, count);
            pending = true;
          }
        }
      }
      if (pending) retryAreas();
      const wanted = current.current.groupAreas && live.length > 0;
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
        rings.push(
          new sdk.CircleOverlay(
            new sdk.Coordinate(area.latitude, area.longitude),
            area.radius,
            { style, enabled: false },
          ),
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
          const group = new sdk!.Annotation(
            cluster.coordinate,
            () => {
              const chip = document.createElement("span");
              chip.textContent = text;
              paintMarker(chip, "cluster");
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
          syncAreas();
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
        if (!Number.isFinite(zoom)) return;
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
        } else current.current.onPick(null);
      });
      instance.addEventListener("select", (event: Event) => {
        const annotation = (event as MapAnnotationSelectionEvent).annotation;
        if (!annotation) return;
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
      setSession({ sdk, map: instance, node, syncAreas });
      report();
    };
    void start().catch(fail);
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      window.clearTimeout(frame);
      window.clearTimeout(retry);
      sdk?.removeEventListener("error", fail);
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
          clusteringIdentifier: marker.bucket ? null : "catalog",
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
  }, [session, display]);

  const { groupAreas } = props;
  useEffect(() => {
    session?.syncAreas();
  }, [session, groupAreas]);

  useEffect(() => {
    const entries = annotations.current;
    return () => entries.clear();
  }, [session]);

  useEffect(() => {
    const pin = annotations.current.get("pin:" + (hoveredId ?? activeId ?? ""));
    if (!pin) return;
    pin.clusteringIdentifier = null;
    if (pin.element) paintMarker(pin.element, "pin", true);
    return () => {
      pin.clusteringIdentifier = "catalog";
      if (pin.element) paintMarker(pin.element, "pin");
    };
  }, [activeId, hoveredId, session, display]);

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
