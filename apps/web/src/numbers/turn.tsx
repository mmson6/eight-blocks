import { IconButton } from "@eightblocks/ui";

/** To the week, month or year before, and back. At the end it stands there and does nothing. */
export const Turn = ({
  to,
  way,
  label,
}: {
  readonly to: string | null;
  readonly way: "back" | "next";
  readonly label: string;
}) => (
  <IconButton icon={way} label={label} look="round" disabled={to === null} {...(to === null ? {} : { to })} />
);
