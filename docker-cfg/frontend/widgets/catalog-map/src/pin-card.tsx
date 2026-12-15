import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { Map as AppleMap, MapKit } from "@apple/mapkit-loader";
import { cardPlacement } from "./card-placement";

/**
 * The host's card for the selected pin, drawn over the map beside that pin. It follows the pin while the camera moves
 * or the map resizes, and Escape closes it.
 */
export function PinCard({
  sdk,
  map,
  node,
  latitude,
  longitude,
  children,
  lift,
  drop,
  onClose,
}: {
  sdk: MapKit;
  map: AppleMap;
  node: HTMLElement;
  latitude: number;
  longitude: number;
  children: ReactNode;
  /** How far above its point the pin reaches, in pixels. */
  lift: number;
  /** How far below it. */
  drop: number;
  onClose: () => void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const tail = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const element = card.current;
    if (!element) return;
    const coordinate = new sdk.Coordinate(latitude, longitude);
    let frame = 0;
    let moving = false;
    const place = () => {
      const page = map.convertCoordinateToPointOnPage(coordinate);
      const box = node.getBoundingClientRect();
      const pin = { x: page.x - window.scrollX - box.left, y: page.y - window.scrollY - box.top };
      const spot = cardPlacement(
        pin,
        { width: element.offsetWidth, height: element.offsetHeight },
        { width: box.width, height: box.height },
        lift,
        drop,
      );
      element.style.transform = `translate(${Math.round(spot.left)}px, ${Math.round(spot.top)}px)`;
      element.style.visibility = spot.hidden ? "hidden" : "visible";
      element.dataset.side = spot.below ? "below" : "above";
      const pointer = tail.current;
      if (pointer) {
        pointer.style.left = `${Math.round(spot.tail) - 6}px`;
        pointer.style.top = spot.below ? "-6px" : "";
        pointer.style.bottom = spot.below ? "" : "-6px";
      }
    };
    const loop = () => {
      place();
      if (moving) frame = requestAnimationFrame(loop);
    };
    const start = () => {
      if (moving) return;
      moving = true;
      frame = requestAnimationFrame(loop);
    };
    const end = () => {
      moving = false;
      cancelAnimationFrame(frame);
      place();
    };
    const onKey = (event: KeyboardEvent) => {
      // Leave Escape to whatever handled it first (a dialog, a menu, a combobox elsewhere on the page).
      if (event.key === "Escape" && !event.defaultPrevented) close.current();
    };
    place();
    map.addEventListener("region-change-start", start);
    map.addEventListener("region-change-end", end);
    const resize = new ResizeObserver(place);
    resize.observe(node);
    resize.observe(element);
    document.addEventListener("keydown", onKey);
    return () => {
      moving = false;
      cancelAnimationFrame(frame);
      map.removeEventListener("region-change-start", start);
      map.removeEventListener("region-change-end", end);
      resize.disconnect();
      document.removeEventListener("keydown", onKey);
    };
  }, [sdk, map, node, latitude, longitude, lift, drop]);

  return (
    <div
      ref={card}
      className="catalog-map-card"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        zIndex: 2,
        visibility: "hidden",
        width: "var(--catalog-map-card-width, min(280px, calc(100% - 16px)))",
        background: "var(--catalog-map-card-background, #ffffff)",
        color: "var(--catalog-map-card-color, #1d2321)",
        borderRadius: "var(--catalog-map-card-radius, 12px)",
        boxShadow: "var(--catalog-map-card-shadow, 0 8px 28px rgba(16, 24, 22, 0.2))",
        font: "var(--catalog-map-card-font, 14px/1.4 system-ui, sans-serif)",
      }}
    >
      <div
        ref={tail}
        aria-hidden="true"
        style={{
          position: "absolute",
          width: 12,
          height: 12,
          transform: "rotate(45deg)",
          background: "var(--catalog-map-card-background, #ffffff)",
        }}
      />
      <div style={{ position: "relative", borderRadius: "inherit", overflow: "hidden" }}>{children}</div>
    </div>
  );
}
