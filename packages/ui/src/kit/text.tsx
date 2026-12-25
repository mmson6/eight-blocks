import type { CSSProperties, ElementType, ReactNode } from "react";
import { cx, type Pair, pair } from "./pair";

interface TextProps {
  readonly children?: ReactNode;
  readonly size?: Pair<number>;
  readonly tone?: "muted" | "accent" | "error" | "warning";
  readonly strong?: boolean;
  readonly nowrap?: boolean;
  readonly align?: "right" | "center";
  readonly as?: ElementType;
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly role?: string;
  readonly id?: string;
}

/** Words. A paragraph is `as="p"`, everything else a span. */
export function Text({
  size,
  tone,
  strong,
  nowrap,
  align,
  as: Tag = "span",
  className,
  style,
  ...rest
}: TextProps) {
  return (
    <Tag
      className={cx(
        "t",
        tone && `t--${tone}`,
        strong && "t--strong",
        nowrap && "t--nowrap",
        align && `t--${align}`,
        Tag === "p" && "t--pretty",
        className,
      )}
      style={{ ...pair("z", size), ...style }}
      {...rest}
    />
  );
}
export const Muted = (props: TextProps) => <Text tone="muted" size={15} {...props} />;
export const P = (props: TextProps) => <Text as="p" tone="muted" {...props} />;

interface TitleProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly id?: string;
}
/** The title of a page that somebody visits. */
export const PageTitle = ({ className, ...rest }: TitleProps) => (
  <h1 className={cx("title title--page", className)} {...rest} />
);
/** The title of a page where somebody does something. */
export const ToolTitle = ({ className, ...rest }: TitleProps) => (
  <h1 className={cx("title title--tool", className)} {...rest} />
);
export const Title = ({ as: Tag = "h2", className, ...rest }: TitleProps & { readonly as?: ElementType }) => (
  <Tag className={cx("title title--section", className)} {...rest} />
);
export const SmallTitle = ({
  as: Tag = "h3",
  className,
  ...rest
}: TitleProps & { readonly as?: ElementType }) => (
  <Tag className={cx("title title--small", className)} {...rest} />
);

/** The big number of a page: a day, a count. */
export const Figure = ({
  size,
  tone,
  children,
}: {
  size: Pair<number>;
  tone?: "accent";
  children: ReactNode;
}) => (
  <span className={cx("figure", tone && "t--accent")} style={pair("z", size)}>
    {children}
  </span>
);
/** A sum that stands large. */
export const Amount = ({
  size,
  children,
}: {
  readonly size?: Pair<number>;
  readonly children: ReactNode;
}) => (
  <span className="amount num" style={pair("z", size)}>
    {children}
  </span>
);
