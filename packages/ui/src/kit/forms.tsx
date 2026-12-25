"use client";

import {
  type ChangeEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useId,
} from "react";
import { Icon } from "./icons";
import { cx } from "./pair";

interface FieldBase {
  readonly label: ReactNode;
  /** One sentence that helps before anything is wrong. */
  readonly help?: ReactNode;
  /** One sentence that says how to put it right. */
  readonly wrong?: string | null | undefined;
  readonly optional?: boolean | undefined;
  /** Stands at the right inside the field: "per month". */
  readonly beside?: ReactNode;
  readonly className?: string | undefined;
  readonly hideLabel?: boolean | undefined;
}

function useField({ help, wrong }: Pick<FieldBase, "help" | "wrong">) {
  const id = useId();
  const described = [wrong ? `${id}-wrong` : null, help ? `${id}-help` : null].filter(Boolean).join(" ");
  return {
    id,
    aria: { "aria-describedby": described || undefined, "aria-invalid": wrong ? true : undefined },
  };
}

function Frame({
  id,
  label,
  help,
  wrong,
  optional,
  beside,
  className,
  hideLabel,
  children,
}: FieldBase & { readonly id: string; readonly children: ReactNode }) {
  return (
    <div className={cx("field", wrong && "field--wrong", className)}>
      <label htmlFor={id} className={cx("field__label", hideLabel && "sr-only")}>
        {label}
        {optional ? <small> optional</small> : null}
      </label>
      {beside ? (
        <span className="field__beside">
          {children}
          <span>{beside}</span>
        </span>
      ) : (
        children
      )}
      {wrong ? (
        <span className="field__wrong" id={`${id}-wrong`}>
          {wrong}
        </span>
      ) : null}
      {help ? (
        <span className="field__help" id={`${id}-help`}>
          {help}
        </span>
      ) : null}
    </div>
  );
}

export function Field({
  label,
  help,
  wrong,
  optional,
  beside,
  className,
  hideLabel,
  ...input
}: FieldBase & Omit<InputHTMLAttributes<HTMLInputElement>, "className">) {
  const { id, aria } = useField({ help, wrong });
  return (
    <Frame {...{ id, label, help, wrong, optional, beside, className, hideLabel }}>
      <input id={id} {...aria} {...input} />
    </Frame>
  );
}

export function TextArea({
  label,
  help,
  wrong,
  optional,
  className,
  hideLabel,
  ...input
}: FieldBase & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className">) {
  const { id, aria } = useField({ help, wrong });
  return (
    <Frame {...{ id, label, help, wrong, optional, className, hideLabel }}>
      <textarea id={id} rows={4} {...aria} {...input} />
    </Frame>
  );
}

export function Select({
  label,
  help,
  wrong,
  optional,
  className,
  hideLabel,
  options,
  ...input
}: FieldBase &
  Omit<SelectHTMLAttributes<HTMLSelectElement>, "className" | "children"> & {
    readonly options: readonly { readonly value: string; readonly label: string }[];
  }) {
  const { id, aria } = useField({ help, wrong });
  return (
    <Frame {...{ id, label, help, wrong, optional, className, hideLabel }}>
      <select id={id} {...aria} {...input}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Frame>
  );
}

/** One of several, each with a line of its own. */
export function Choices<T extends string>({
  name,
  legend,
  value,
  onChange,
  options,
  hideLegend,
}: {
  readonly name: string;
  readonly legend: ReactNode;
  readonly hideLegend?: boolean;
  readonly value: T | null;
  readonly onChange: (value: T) => void;
  readonly options: readonly {
    readonly value: T;
    readonly title: ReactNode;
    readonly detail?: ReactNode;
    /** Shown, with the reason in `detail`, but not to be had. */
    readonly disabled?: boolean;
  }[];
}) {
  return (
    <fieldset className="plain-fieldset">
      <legend className={hideLegend ? "sr-only" : "field__label"}>{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className="choice">
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={value === o.value}
            disabled={o.disabled}
            onChange={() => onChange(o.value)}
          />
          <span className="choice__body">
            <span className="t t--strong">{o.title}</span>
            {o.detail ? <span className="t t--muted">{o.detail}</span> : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function Check({
  children,
  sub,
  ...input
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "className"> & {
  readonly children: ReactNode;
  readonly sub?: ReactNode;
}) {
  return (
    <label className="check">
      <input type="checkbox" {...input} />
      <span>
        {children}
        {sub ? <small>{sub}</small> : null}
      </span>
    </label>
  );
}

/** On or off, and it counts at once. */
export function Toggle({
  label,
  sub,
  on,
  onChange,
  disabled,
}: {
  readonly label: string;
  readonly sub?: ReactNode;
  readonly on: boolean;
  readonly onChange: (on: boolean) => void;
  readonly disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="toggle">
      <span className="stack">
        <span className="t t--strong" id={id}>
          {label}
        </span>
        {sub ? <span className="t t--muted">{sub}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={id}
        disabled={disabled}
        onClick={() => onChange(!on)}
      />
    </div>
  );
}

/** Two or three choices beside each other: Pickup, Ship. */
export function Segments<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  readonly label: string;
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly options: readonly { readonly value: T; readonly label: ReactNode; readonly disabled?: boolean }[];
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be laid out as this grid everywhere
    <div role="group" aria-label={label} className="segments">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Round buttons of which one, or several, are chosen. */
export function Chips<T extends string>({
  label,
  options,
  chosen,
  onPress,
  wrap,
}: {
  readonly label: string;
  readonly options: readonly { readonly value: T; readonly label: ReactNode }[];
  readonly chosen: readonly T[];
  readonly onPress: (value: T) => void;
  readonly wrap?: boolean;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: buttons, not fields
    <div role="group" aria-label={label} className={cx("chips", wrap && "chips--wrap")}>
      {options.map((o) => {
        const on = chosen.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            className={cx("btn btn--small", on ? "btn--chosen" : "btn--chip")}
            aria-pressed={on}
            onClick={() => onPress(o.value)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** A number to play with: what would happen if. The exact one is written beside the name. */
export function Slider({
  label,
  sub,
  shown,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  readonly label: string;
  /** How it stands now. */
  readonly sub?: string | undefined;
  /** The value in words: "$22", "50%". */
  readonly shown: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className="slider">
      <label htmlFor={id}>
        {label}
        {sub ? <small>{sub}</small> : null}
      </label>
      <output htmlFor={id} className="num">
        {shown}
      </output>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={shown}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

/** How many. */
export function Stepper({
  label,
  value,
  onChange,
  min = 1,
  max = 20,
}: {
  /** What is counted: "Ethiopia Guji Hambela". */
  readonly label: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly min?: number;
  readonly max?: number;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: buttons with a count between them
    <div role="group" aria-label={`How many: ${label}`} className="stepper">
      <button
        type="button"
        aria-label="One fewer"
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Icon name="minus" size={18} stroke={2} />
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label="One more" disabled={value >= max} onClick={() => onChange(value + 1)}>
        <Icon name="plus" size={18} stroke={2} />
      </button>
    </div>
  );
}

export function SearchBox({
  label,
  value,
  onChange,
  ...input
}: Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "type"> & {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <label className="search">
      <Icon name="search" size={22} stroke={1.6} />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
        {...input}
      />
    </label>
  );
}
