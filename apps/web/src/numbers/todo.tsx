import { Muted, Stack, Title } from "@eightblocks/ui";
import type { ReactNode } from "react";

/** Things to do, one below the other, each with the button that does it. */
export const Todos = ({
  title,
  children,
  note,
}: {
  readonly title: ReactNode;
  readonly children: ReactNode;
  readonly note?: ReactNode;
}) => (
  <Stack gap={[10, 14]} as="section">
    <Title>{title}</Title>
    <ul className="todos">{children}</ul>
    {note ? <Muted size={14}>{note}</Muted> : null}
  </Stack>
);

/** What to do, why, and the button. */
export const Todo = ({
  title,
  text,
  children,
}: {
  readonly title: ReactNode;
  readonly text?: ReactNode;
  readonly children?: ReactNode;
}) => (
  <li>
    <span className="todos__words">
      <strong>{title}</strong>
      {text ? <span>{text}</span> : null}
    </span>
    {children ? <span className="todos__do">{children}</span> : null}
  </li>
);

/** The color of a place beside its name. */
export const Swatch = ({ color }: { readonly color: string }) => (
  <i className="swatch" style={{ background: color }} aria-hidden="true" />
);
export const PlaceMark = ({ color, children }: { readonly color: string; readonly children: ReactNode }) => (
  <span className="place-mark">
    <Swatch color={color} />
    {children}
  </span>
);
