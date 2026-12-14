import { useEffect, useLayoutEffect, useRef } from "react";
import type { Map as AppleMap } from "@apple/mapkit-loader";
import type { CatalogMapPoint } from "./types";
import { simplifyStroke } from "./freehand";

type Pixel = { x: number; y: number };
type EditorProps = {
  map: AppleMap;
  node: HTMLElement;
  points: readonly CatalogMapPoint[];
  add: (point: CatalogMapPoint) => void;
  stroke: (points: CatalogMapPoint[], closed: boolean) => void;
  limit: number;
};

/** Screen-space ink is independent of the SDK's asynchronous overlay rendering. */
export function BoundaryEditor(props: EditorProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef(props);
  const repaint = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    current.current = props;
    repaint.current();
  }, [props]);
  const { map, node } = props;
  useEffect(() => {
    const sheet = canvas.current!;
    const frame = node.parentElement;
    if (!frame) return;
    let pointer: number | null = null,
      dragging = false,
      raf = 0;
    let samples: Pixel[] = [];
    let hover: Pixel | null = null;
    let keyCursor: Pixel | null = null;
    let showNextEdge = true;
    const previousTouch = node.style.touchAction,
      previousCursor = node.style.cursor;
    const canPan = map.isScrollEnabled,
      canZoom = map.isZoomEnabled;
    map.isScrollEnabled = false;
    map.isZoomEnabled = false;
    node.style.touchAction = "none";
    node.style.cursor = "crosshair";
    function paint() {
      const ctx = sheet.getContext("2d");
      if (!ctx) return;
      const rect = sheet.getBoundingClientRect(),
        scale = window.devicePixelRatio || 1;
      if (!rect.width || !rect.height) return;
      const width = Math.round(rect.width * scale),
        height = Math.round(rect.height * scale);
      if (sheet.width !== width || sheet.height !== height) {
        sheet.width = width;
        sheet.height = height;
      }
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);
      const points = dragging
        ? samples
        : current.current.points.map((p) => {
            const at = map.convertCoordinateToPointOnPage(p);
            return {
              x: at.x - scrollX - rect.left,
              y: at.y - scrollY - rect.top,
            };
          });
      if (keyCursor) {
        ctx.strokeStyle = "#075f77";
        ctx.lineWidth = 2;
        ctx.strokeRect(keyCursor.x - 4, keyCursor.y - 4, 8, 8);
      }
      if (!points.length) return;
      const first = points[0]!,
        last = points[points.length - 1]!;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);
      for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
      ctx.fillStyle = "rgba(15,112,137,.16)";
      ctx.fill("evenodd");
      ctx.lineWidth = 5;
      ctx.strokeStyle = "white";
      ctx.stroke();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#075f77";
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      if (points.length >= 3) ctx.lineTo(first.x, first.y);
      const next = keyCursor ?? hover;
      if (!dragging && next && showNextEdge) {
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(next.x, next.y);
      }
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(first.x, first.y, 5, 0, 2 * Math.PI);
      ctx.fillStyle = "white";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    function requestPaint() {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          paint();
        });
    }
    repaint.current = requestPaint;
    const observer = new ResizeObserver(requestPaint);
    observer.observe(node);
    map.addEventListener("region-change-end", requestPaint);
    function local(event: PointerEvent) {
      const rect = sheet.getBoundingClientRect();
      return {
        x: Math.min(rect.width, Math.max(0, event.clientX - rect.left)),
        y: Math.min(rect.height, Math.max(0, event.clientY - rect.top)),
      };
    }
    function coordinate(p: Pixel) {
      const rect = sheet.getBoundingClientRect();
      const { latitude, longitude } = map.convertPointOnPageToCoordinate(
        new DOMPoint(rect.left + scrollX + p.x, rect.top + scrollY + p.y),
      );
      return { latitude, longitude };
    }
    function down(e: PointerEvent) {
      if (
        !e.isPrimary ||
        e.button !== 0 ||
        !(e.target instanceof Element) ||
        !node.contains(e.target) ||
        e.target.closest("a,button,.mk-controls-container")
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      keyCursor = null;
      pointer = e.pointerId;
      samples = [local(e)];
      dragging = false;
      hover = null;
      node.setPointerCapture(pointer);
      requestPaint();
    }
    function sample(p: Pixel) {
      const first = samples[0]!,
        last = samples[samples.length - 1]!;
      if (Math.hypot(p.x - first.x, p.y - first.y) >= 5) dragging = true;
      if (Math.hypot(p.x - last.x, p.y - last.y) >= 1) samples.push(p);
    }
    function move(e: PointerEvent) {
      if (pointer === null) {
        hover = e.pointerType === "mouse" ? local(e) : null;
        requestPaint();
        return;
      }
      if (pointer !== e.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      for (const ev of e.getCoalescedEvents?.() ?? []) sample(local(ev));
      sample(local(e));
      requestPaint();
    }
    function reset() {
      if (pointer !== null && node.hasPointerCapture(pointer))
        node.releasePointerCapture(pointer);
      pointer = null;
      dragging = false;
      samples = [];
      hover = null;
      requestPaint();
    }
    function up(e: PointerEvent) {
      if (pointer !== e.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      const end = local(e);
      sample(end);
      if (dragging) {
        const points = simplifyStroke(samples, current.current.limit);
        const first = points[0]!,
          last = points[points.length - 1]!;
        const closed =
          points.length > 3 &&
          Math.hypot(last.x - first.x, last.y - first.y) <= 8;
        if (closed) points.pop();
        showNextEdge = false;
        current.current.stroke(points.map(coordinate), closed);
      } else {
        showNextEdge = true;
        current.current.add(coordinate(end));
      }
      reset();
    }
    function cancel(e: PointerEvent) {
      if (pointer === e.pointerId) reset();
    }
    function leave() {
      hover = null;
      requestPaint();
    }
    function keydown(event: KeyboardEvent) {
      const rect = sheet.getBoundingClientRect();
      const at = keyCursor ?? { x: rect.width / 2, y: rect.height / 2 };
      const step = event.shiftKey ? 32 : 8;
      switch (event.key) {
        case "ArrowLeft":
          at.x = Math.max(0, at.x - step);
          break;
        case "ArrowRight":
          at.x = Math.min(rect.width, at.x + step);
          break;
        case "ArrowUp":
          at.y = Math.max(0, at.y - step);
          break;
        case "ArrowDown":
          at.y = Math.min(rect.height, at.y + step);
          break;
        case "Enter":
        case " ":
          if (!event.repeat) current.current.add(coordinate(at));
          break;
        default:
          return;
      }
      event.preventDefault();
      keyCursor = at;
      showNextEdge = true;
      requestPaint();
    }
    function blur() {
      keyCursor = null;
      requestPaint();
    }
    sheet.addEventListener("keydown", keydown);
    sheet.addEventListener("blur", blur);
    frame.addEventListener("pointerdown", down, true);
    frame.addEventListener("pointermove", move, true);
    frame.addEventListener("pointerup", up, true);
    frame.addEventListener("pointercancel", cancel, true);
    frame.addEventListener("lostpointercapture", cancel, true);
    frame.addEventListener("pointerleave", leave);
    requestPaint();
    return () => {
      sheet.removeEventListener("keydown", keydown);
      sheet.removeEventListener("blur", blur);
      frame.removeEventListener("pointerdown", down, true);
      frame.removeEventListener("pointermove", move, true);
      frame.removeEventListener("pointerup", up, true);
      frame.removeEventListener("pointercancel", cancel, true);
      frame.removeEventListener("lostpointercapture", cancel, true);
      frame.removeEventListener("pointerleave", leave);
      reset();
      cancelAnimationFrame(raf);
      observer.disconnect();
      repaint.current = () => {};
      map.removeEventListener("region-change-end", requestPaint);
      node.style.touchAction = previousTouch;
      node.style.cursor = previousCursor;
      map.isScrollEnabled = canPan;
      map.isZoomEnabled = canZoom;
    };
  }, [map, node]);
  return (
    <canvas
      className="catalog-map-boundary-draft"
      tabIndex={0}
      aria-label="Draw search boundary. Use arrow keys to move and Enter to add a corner."
      ref={canvas}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
      }}
    />
  );
}
