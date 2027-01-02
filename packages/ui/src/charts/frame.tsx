"use client";

import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";

/** How wide the place of a chart is. The server draws it for `first`, the browser corrects that at once. */
export function useWidth(first: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(first);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const measure = () => setWidth(Math.max(200, Math.round(box.clientWidth)));
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(box);
    return () => seen.disconnect();
  }, []);
  return { ref, width };
}

interface Shown {
  readonly x: number;
  readonly y: number;
  readonly right: boolean;
  readonly lines: readonly string[];
}

/** Whoever points at a mark inside reads what it says. The same numbers stand in the table, for everybody else. */
export function Tips({ children }: { readonly children: ReactNode }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // Somebody turned the phone: the mark is somewhere else now.
  useEffect(() => {
    if (!shown) return;
    const away = () => setShown(null);
    window.addEventListener("resize", away);
    return () => window.removeEventListener("resize", away);
  }, [shown]);
  const look = (event: PointerEvent) => {
    const mark = (event.target as Element).closest?.("[data-t]");
    const text = mark?.getAttribute("data-t");
    const frame = box.current?.getBoundingClientRect();
    // A chart inside another one says it by itself.
    if (!text || !frame || mark?.closest(".tips") !== box.current) return setShown(null);
    const x = event.clientX - frame.left;
    setShown({ x, y: event.clientY - frame.top, right: x > frame.width / 2, lines: text.split("|") });
  };
  return (
    <div
      ref={box}
      className="tips"
      onPointerMove={look}
      onPointerDown={look}
      onPointerLeave={() => setShown(null)}
    >
      {children}
      {shown ? (
        <div
          className="tip"
          aria-hidden="true"
          // It stands on the side with more room, and takes no more than is there.
          style={{
            top: shown.y,
            ...(shown.right
              ? { right: `calc(100% - ${shown.x - 14}px)`, maxWidth: `min(280px, ${shown.x - 14}px)` }
              : { left: shown.x + 14, maxWidth: `min(280px, 100% - ${shown.x + 14}px)` }),
          }}
        >
          {shown.lines.map((line, i) => {
            const color = /: (#[0-9A-Fa-f]{6})$/.exec(line)?.[1];
            const text = color ? line.slice(0, -9) : line;
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: the lines of one mark
              <span key={i} className={i === 0 ? "tip__name" : undefined}>
                {color ? <i style={{ background: color }} /> : null}
                {text}
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/** A chart with its title. The title says what it shows, "Table" gives the same numbers as text. */
export function ChartBox({
  title,
  sub,
  table,
  legend,
  note,
  aside,
  children,
}: {
  readonly title: ReactNode;
  readonly sub?: ReactNode;
  readonly table?: ReactNode;
  readonly legend?: ReactNode;
  readonly note?: ReactNode;
  /** Stands beside "Table", a choice of time for example. */
  readonly aside?: ReactNode;
  readonly children: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <figure className="figure-box">
      <figcaption>
        <span className="stack">
          <span className="title title--chart">{title}</span>
          {sub ? <span className="t t--muted">{sub}</span> : null}
        </span>
        {table ? (
          <button
            type="button"
            className="figure-box__switch"
            aria-pressed={asTable}
            onClick={() => setAsTable(!asTable)}
          >
            {asTable ? "Chart" : "Table"}
          </button>
        ) : null}
      </figcaption>
      {aside}
      {asTable ? table : <Tips>{children}</Tips>}
      {asTable ? null : legend}
      {note ? <p className="t t--muted figure-box__note">{note}</p> : null}
    </figure>
  );
}
