import { cx } from "../kit/pair";
import { KEEP } from "./colors";
import { tip } from "./scale";

export interface RunwayRow {
  readonly name: string;
  readonly sub: string;
  /** How long it lasts. */
  readonly days: number;
  /** In so many days the order has to go out. */
  readonly orderIn: number | null;
  readonly late: boolean;
  /** "Order by Apr 22" */
  readonly text: string;
}
/** How long each green coffee lasts, and when the next one has to be ordered. */
export function Runway({
  rows,
  weeks,
  labels,
  label,
}: {
  readonly rows: readonly RunwayRow[];
  readonly weeks: number;
  readonly labels: readonly string[];
  readonly label: string;
}) {
  const whole = weeks * 7;
  const at = (days: number) => `${(Math.min(Math.max(days, 0), whole) / whole) * 100}%`;
  const lines = labels.map((l, i) => (
    <span key={l} className="runway__week" style={{ left: `${(i / labels.length) * 100}%` }} />
  ));
  return (
    <div className="runway">
      <div className="runway__head" aria-hidden="true">
        <span />
        <span className="runway__days">
          {labels.map((l, i) => (
            <span key={l} style={{ left: `${(i / labels.length) * 100}%` }}>
              {l}
            </span>
          ))}
        </span>
        <span />
      </div>
      <ul aria-label={label}>
        {rows.map((r) => (
          <li key={r.name}>
            <span className="hbars__name">
              <strong>{r.name}</strong>
              <small>{r.sub}</small>
            </span>
            <span className="runway__bar" aria-hidden="true" {...tip(r.name, r.text, r.sub)}>
              {lines}
              <span
                className="runway__fill"
                style={{ width: at(r.days), background: r.late ? "var(--color-warning)" : KEEP }}
              />
              {r.orderIn !== null && r.orderIn < whole ? (
                <span className="mark" style={{ left: at(r.orderIn) }} />
              ) : null}
            </span>
            <span className={cx("runway__text", r.late && "t--warning")}>{r.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
