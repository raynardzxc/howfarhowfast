import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

interface Props {
  /** always visible, also the part you drag */
  header: ReactNode;
  children: ReactNode;
  /** reports how tall the collapsed sheet is, so the map can keep clear of it */
  onPeekHeight: (px: number) => void;
}

type Snap = "peek" | "half" | "full";

/**
 * Phone bottom sheet. Collapsed it shows only the header (what the map is
 * showing and the legend), so the map stays visible; drag it or tap the
 * handle to pull the settings up. Snaps to collapsed, half and nearly full.
 */
export default function Sheet({ header, children, onPeekHeight }: Props) {
  const headerRef = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState(170);
  const [snap, setSnap] = useState<Snap>("peek");
  const [dragH, setDragH] = useState<number | null>(null);
  const drag = useRef<{ y: number; h: number; t: number; moved: boolean } | null>(null);
  const [viewH, setViewH] = useState(() => window.innerHeight);

  useEffect(() => {
    const onResize = () => setViewH(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // The collapsed height follows the header, which changes with its content.
  useLayoutEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const measure = () => setPeek(Math.ceil(el.getBoundingClientRect().height) + 8);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => onPeekHeight(peek), [peek, onPeekHeight]);

  // Keep clear of the search pill at the top when fully open.
  const heights: Record<Snap, number> = {
    peek,
    half: Math.max(peek, Math.round(viewH * 0.5)),
    full: Math.max(peek, viewH - 84),
  };
  const height = dragH ?? heights[snap];

  const onPointerDown = (e: React.PointerEvent) => {
    // Buttons in the header stay buttons.
    if ((e.target as HTMLElement).closest("button, a, select, input")) return;
    drag.current = { y: e.clientY, h: height, t: performance.now(), moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dy = d.y - e.clientY;
    if (Math.abs(dy) > 4) d.moved = true;
    if (d.moved) setDragH(Math.min(heights.full, Math.max(peek, d.h + dy)));
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) {
      // A tap toggles between collapsed and half open.
      setSnap(snap === "peek" ? "half" : "peek");
      setDragH(null);
      return;
    }
    const h = dragH ?? d.h;
    const velocity = (d.y - e.clientY) / Math.max(1, performance.now() - d.t); // px/ms, up > 0
    let next: Snap;
    if (velocity > 0.6) next = h < heights.half ? "half" : "full";
    else if (velocity < -0.6) next = h > heights.half ? "half" : "peek";
    else {
      next = (Object.keys(heights) as Snap[]).reduce((best, s) =>
        Math.abs(heights[s] - h) < Math.abs(heights[best] - h) ? s : best
      );
    }
    setSnap(next);
    setDragH(null);
  };

  return (
    <section
      className={`sheet${dragH !== null ? " dragging" : ""}`}
      style={{ height }}
      aria-label="Map settings"
    >
      <div
        ref={headerRef}
        className="sheet-header"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <button
          type="button"
          className="sheet-handle"
          aria-label={snap === "peek" ? "Show settings" : "Hide settings"}
          aria-expanded={snap !== "peek"}
          onClick={() => setSnap(snap === "peek" ? "half" : "peek")}
        />
        {header}
      </div>
      <div className="sheet-body">{children}</div>
    </section>
  );
}
