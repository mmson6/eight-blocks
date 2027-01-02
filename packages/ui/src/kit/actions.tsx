import Link from "next/link";
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { cx } from "./pair";

/** `main` stands once on a page: the one thing it is there for. */
export type Look = "main" | "second" | "ink" | "quiet" | "danger" | "chip" | "chosen";

export interface ButtonLook {
  readonly look?: Look;
  /** 44 px instead of 52, for tables and rows. */
  readonly small?: boolean;
  /** As wide as its place: always, or only on a phone. */
  readonly full?: boolean | "phone";
  /** Words at the left, a sum or an arrow at the right. */
  readonly spread?: boolean;
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly children: ReactNode;
}

const classes = ({ look = "main", small, full, spread, className }: ButtonLook): string =>
  cx(
    "btn",
    look !== "main" && `btn--${look}`,
    small && "btn--small",
    full === true && "btn--full",
    full === "phone" && "btn--full-phone",
    spread && "btn--spread",
    className,
  );

/** Something that goes somewhere is a link, also when it looks like a button. */
export function ButtonLink({
  to,
  label,
  outside,
  scroll,
  ...look
}: ButtonLook & {
  readonly to: string;
  /** For a screen reader, when the words alone do not say enough. */
  readonly label?: string;
  /** Leaves our pages: another site, or a file to keep. */
  readonly outside?: boolean;
  readonly scroll?: boolean;
}) {
  const common = { className: classes(look), style: look.style, "aria-label": label };
  if (outside || /^(https?:|mailto:|tel:)/.test(to)) {
    return (
      <a href={to} {...common} {...(outside ? { rel: "noopener" } : {})}>
        {look.children}
      </a>
    );
  }
  return (
    <Link href={to} {...common} {...(scroll === undefined ? {} : { scroll })}>
      {look.children}
    </Link>
  );
}

/** Something that does something. `busy`: at work. The words stay, a small ring turns before them. */
export function Button({
  look,
  small,
  full,
  spread,
  className,
  busy,
  type = "button",
  disabled,
  ...rest
}: ButtonLook &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "style" | "className"> & {
    readonly busy?: boolean;
  }) {
  return (
    <button
      type={type}
      className={classes({ look, small, full, spread, className, children: null } as ButtonLook)}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      disabled={disabled}
      {...rest}
    />
  );
}

/** Words that lead somewhere, on their own. */
export function TextLink({
  to,
  size,
  children,
  label,
}: {
  readonly to: string;
  readonly size?: number;
  readonly children: ReactNode;
  readonly label?: string;
}) {
  const style = size ? ({ "--z": `${size}px` } as CSSProperties) : undefined;
  return /^(https?:|mailto:|tel:)/.test(to) ? (
    <a className="link" href={to} style={style} aria-label={label} rel="noopener">
      {children}
    </a>
  ) : (
    <Link className="link" href={to} style={style} aria-label={label}>
      {children}
    </Link>
  );
}

/** A link inside a sentence. */
export const Inline = ({ to, children }: { readonly to: string; readonly children: ReactNode }) =>
  /^(https?:|mailto:|tel:)/.test(to) ? (
    <a className="inline" href={to}>
      {children}
    </a>
  ) : (
    <Link className="inline" href={to}>
      {children}
    </Link>
  );

/** A drawing that is a button. Its label says what it does. */
export function IconButton({
  icon,
  label,
  look,
  size = 22,
  to,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  readonly icon: IconName;
  readonly label: string;
  readonly look?: "round" | "lined";
  readonly size?: number;
  readonly to?: string;
}) {
  const className = cx("icon-btn", look && `icon-btn--${look}`, rest.className);
  if (to) {
    return (
      <Link href={to} className={className} aria-label={label}>
        <Icon name={icon} size={size} />
      </Link>
    );
  }
  return (
    <button type="button" {...rest} className={className} aria-label={label}>
      <Icon name={icon} size={size} />
    </button>
  );
}
