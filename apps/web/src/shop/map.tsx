"use client";

import { IconButton } from "@eightblocks/ui";
import { type PointerEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";

export interface Point {
  readonly lat: number;
  readonly lng: number;
}
export interface Pin {
  readonly id: string;
  readonly at: Point;
  readonly name: string;
  /** Stands on the pin. Without it the pin is a dot. */
  readonly label?: string;
  readonly me?: boolean;
}

const TILE = 256;
/** Where a point lies on the flat map of the whole world, in pixels at this zoom (Web Mercator). */
const project = ({ lat, lng }: Point, zoom: number) => {
  const size = TILE * 2 ** zoom;
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * size, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size };
};
const unproject = (x: number, y: number, zoom: number): Point => {
  const size = TILE * 2 ** zoom;
  const n = Math.PI - (2 * Math.PI * y) / size;
  return { lng: (x / size) * 360 - 180, lat: (180 / Math.PI) * Math.atan(Math.sinh(n)) };
};

/** The view in which all points are seen. */
function fit(
  points: readonly Point[],
  width: number,
  height: number,
): { center: Point; zoom: number } | null {
  const [first] = points;
  if (!first) return null;
  if (points.length === 1) return { center: first, zoom: 14 };
  const flat = points.map((p) => project(p, 0));
  const [x0, x1] = [Math.min(...flat.map((p) => p.x)), Math.max(...flat.map((p) => p.x))];
  const [y0, y1] = [Math.min(...flat.map((p) => p.y)), Math.max(...flat.map((p) => p.y))];
  const room = Math.min((width * 0.78) / Math.max(x1 - x0, 1e-6), (height * 0.7) / Math.max(y1 - y0, 1e-6));
  return {
    center: unproject((x0 + x1) / 2, (y0 + y1) / 2, 0),
    zoom: Math.max(3, Math.min(15, Math.floor(Math.log2(room) * 4) / 4)),
  };
}

const TILES = process.env.NEXT_PUBLIC_MAP_TILES_URL ?? "";
const CREDIT = process.env.NEXT_PUBLIC_MAP_CREDIT ?? "© OpenStreetMap contributors";

/**
 * A small map of our own: pictures of the ground from one address (a setting), pins on top. No library, and nobody
 * learns which pins somebody looks at. Without a map service it shows a quiet street pattern, and the list beside it
 * says everything the map says.
 */
export function PlaceMap({
  pins,
  chosen,
  onChoose,
  label,
  className,
  children,
  zoomButtons = true,
}: {
  readonly pins: readonly Pin[];
  readonly chosen?: string | null;
  readonly onChoose?: (id: string) => void;
  readonly label: string;
  readonly className?: string;
  readonly children?: ReactNode;
  readonly zoomButtons?: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<{ center: Point; zoom: number } | null>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const look = new ResizeObserver(([entry]) => {
      const box = entry?.contentRect;
      if (box) setSize({ w: box.width, h: box.height });
    });
    look.observe(el);
    return () => look.disconnect();
  }, []);

  const ids = pins.map((p) => p.id).join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: other pins or another size start with a new view
  useEffect(() => {
    if (size)
      setView(
        fit(
          pins.map((p) => p.at),
          size.w,
          size.h,
        ),
      );
  }, [ids, size?.w, size?.h]);

  const zoomBy = useCallback(
    (by: number) => setView((v) => v && { ...v, zoom: Math.max(3, Math.min(17, v.zoom + by)) }),
    [],
  );
  const moveBy = useCallback((dx: number, dy: number) => {
    setView((v) => {
      if (!v) return v;
      const c = project(v.center, v.zoom);
      return { ...v, center: unproject(c.x - dx, c.y - dy, v.zoom) };
    });
  }, []);

  const down = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, a, .map__card")) return;
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const move = (e: PointerEvent) => {
    const from = drag.current;
    if (!from) return;
    moveBy(e.clientX - from.x, e.clientY - from.y);
    drag.current = { x: e.clientX, y: e.clientY, moved: true };
  };
  const up = () => {
    drag.current = null;
    setDragging(false);
  };

  const c = view && project(view.center, view.zoom);
  const at = (p: Point) => {
    if (!view || !c || !size) return { left: 0, top: 0 };
    const q = project(p, view.zoom);
    return { left: q.x - c.x + size.w / 2, top: q.y - c.y + size.h / 2 };
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: a map is a group of pins
    <div
      ref={frame}
      className={`map ${className ?? ""}`}
      role="group"
      aria-label={label}
      style={{ cursor: dragging ? "grabbing" : "grab", touchAction: "none" }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {view && size && c ? <Ground view={view} size={size} c={c} /> : null}
      {view && size
        ? pins.map((p) => {
            const place = at(p.at);
            if (place.left < -80 || place.top < -40 || place.left > size.w + 80 || place.top > size.h + 40)
              return null;
            const kind = p.me ? "pin pin--me" : p.label ? "pin pin--open" : "pin";
            if (p.me || !onChoose) {
              return (
                <span key={p.id} className={kind} style={place}>
                  {p.label ? <span>{p.label}</span> : <span className="sr-only">{p.name}</span>}
                </span>
              );
            }
            return (
              <button
                key={p.id}
                type="button"
                className={kind}
                style={place}
                aria-pressed={chosen === p.id}
                onClick={() => onChoose(p.id)}
              >
                {p.label ? <span>{p.label}</span> : <span className="sr-only">{p.name}</span>}
              </button>
            );
          })
        : null}
      {zoomButtons ? (
        <div className="map__zoom">
          <IconButton icon="plus" look="lined" label="Zoom in" onClick={() => zoomBy(1)} />
          <IconButton icon="minus" look="lined" label="Zoom out" onClick={() => zoomBy(-1)} />
        </div>
      ) : null}
      {TILES ? <span className="map__credit">{CREDIT}</span> : null}
      {children}
    </div>
  );
}

function Ground({
  view,
  size,
  c,
}: {
  readonly view: { readonly center: Point; readonly zoom: number };
  readonly size: { readonly w: number; readonly h: number };
  readonly c: { readonly x: number; readonly y: number };
}) {
  if (!TILES) {
    // A mile is a mile at every zoom, so the pattern moves and grows with the pins.
    const mile = (TILE * 2 ** view.zoom) / (24_901 * Math.cos((view.center.lat * Math.PI) / 180));
    const step = mile / 2;
    const [ox, oy] = [size.w / 2 - (c.x % step), size.h / 2 - (c.y % step)];
    return (
      <svg width="100%" height="100%" aria-hidden="true">
        <defs>
          <pattern id="streets" width={step} height={step} patternUnits="userSpaceOnUse" x={ox} y={oy}>
            <path d={`M0 0H${step}M0 0V${step}`} stroke="#ffffff" strokeWidth={Math.max(2, step / 14)} />
            <path
              d={`M0 ${step / 2}H${step}M${step / 2} 0V${step}`}
              stroke="#ffffff"
              strokeOpacity={0.65}
              strokeWidth={Math.max(1, step / 30)}
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#streets)" />
      </svg>
    );
  }
  const z = Math.round(view.zoom);
  const scale = 2 ** (view.zoom - z);
  const tile = TILE * scale;
  const [cx, cy] = [c.x / scale, c.y / scale];
  const [x0, y0] = [cx - size.w / 2 / scale, cy - size.h / 2 / scale];
  const tiles = [];
  for (let x = Math.floor(x0 / TILE); x * TILE < x0 + size.w / scale; x++) {
    for (let y = Math.floor(y0 / TILE); y * TILE < y0 + size.h / scale; y++) {
      if (y < 0 || y >= 2 ** z) continue;
      const world = 2 ** z;
      const src = TILES.replace("{z}", String(z))
        .replace("{x}", String(((x % world) + world) % world))
        .replace("{y}", String(y));
      tiles.push(
        <img
          key={`${z}/${x}/${y}`}
          src={src}
          alt=""
          draggable={false}
          style={{
            position: "absolute",
            left: (x * TILE - x0) * scale,
            top: (y * TILE - y0) * scale,
            width: tile + 0.5,
            height: tile + 0.5,
            pointerEvents: "none",
          }}
        />,
      );
    }
  }
  return <>{tiles}</>;
}
