import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary";

function classes(variant: Variant, className?: string) {
  return ["hb-button", `hb-button--${variant}`, className].filter(Boolean).join(" ");
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
}

/** Pill button, 52px tall. Use `primary` once per screen. */
export function Button({ variant = "primary", className, type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={classes(variant, className)} {...rest} />;
}

export interface ButtonLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  variant?: Variant;
}

/** The same look for navigation. A link that goes somewhere should be an <a>, not a <button>. */
export function ButtonLink({ variant = "primary", className, ...rest }: ButtonLinkProps) {
  return <a className={classes(variant, className)} {...rest} />;
}
