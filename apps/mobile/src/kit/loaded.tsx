import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiError } from "../api/ask";
import { byOs } from "../look/os";
import { Box } from "./box";
import { Button } from "./button";
import { Icon } from "./icon";
import { Shape } from "./marks";
import { Card } from "./rows";
import { T } from "./text";

export type Trouble = "no_signal" | "down" | "gone" | "sign_in" | "ours";

export function troubleOf(error: unknown): Trouble {
  if (!(error instanceof ApiError)) return "ours";
  if (error.code === "no_answer" && error.status === 0) return "no_signal";
  if ([502, 503, 504].includes(error.status)) return "down";
  if (error.code === "sign_in") return "sign_in";
  if (error.code === "not_found" || error.code === "not_yours" || error.code === "invalid_request")
    return "gone";
  return "ours";
}

/**
 * What a page is made of, or in its place why there is nothing. An answer that is there already stays, also when the next one does not
 * come: then a line above it says so (`StaleLine`).
 */
export function Loaded<T>({
  of,
  shape,
  gone,
  children,
}: {
  readonly of: UseQueryResult<T, Error>;
  /** What stands there while it loads. */
  readonly shape?: ReactNode;
  /** Its own words when it does not exist. */
  readonly gone?: ReactNode;
  readonly children: (data: T) => ReactNode;
}) {
  if (of.data !== undefined) return children(of.data);
  if (of.isPending && of.fetchStatus !== "paused" && !of.isError) return shape ?? <Waiting />;
  const trouble = of.isError ? troubleOf(of.error) : "no_signal";
  if (trouble === "gone" && gone) return gone;
  return <TroubleCard trouble={trouble} again={() => void of.refetch()} busy={of.isFetching} />;
}

/** For a sheet that is made of several answers: what it shows until all of them are there. */
export function StillComing({ of }: { readonly of: readonly UseQueryResult<unknown, Error>[] }) {
  const open = of.filter((q) => q.data === undefined);
  const next = open.find((q) => q.isError) ?? open[0];
  return next ? <Loaded of={next}>{() => null}</Loaded> : <Waiting />;
}

/** A page that nobody has seen yet, while it comes. */
export function Waiting() {
  return (
    <Box gap={22} accessibilityLabel="Loading" accessibilityRole="progressbar">
      <Shape h={300} round={byOs(34, 28)} />
      <Shape h={24} w="50%" round={12} />
      <Shape h={72} />
      <Shape h={72} />
    </Box>
  );
}

const SAYS: Readonly<Record<Trouble, readonly [title: string, text: string]>> = {
  no_signal: ["This needs a signal.", "Your orders, pickup code, shelf and brew guides work without one."],
  down: [
    "We are closed for a moment.",
    "We are fixing it. Orders you already placed are safe, and pickups work as usual.",
  ],
  gone: ["This is not here any more.", "The link is old, or it belongs to another account."],
  sign_in: ["Sign in to see this.", "Your orders and points are in your account."],
  ours: ["This did not load.", "That is our mistake, and we already know about it."],
};

export function TroubleCard({
  trouble,
  title,
  text,
  again,
  busy = false,
}: {
  readonly trouble: Trouble;
  readonly title?: string | undefined;
  readonly text?: string | undefined;
  readonly again: () => void;
  readonly busy?: boolean;
}) {
  const [says, more] = SAYS[trouble];
  return (
    <Card gap={12}>
      {trouble === "no_signal" ? <Icon name="noSignal" size={36} stroke={1.7} /> : null}
      <T k="heroSmall">{title ?? says}</T>
      <T k="body" tone="soft">
        {text ?? more}
      </T>
      {trouble === "sign_in" ? (
        <Button to="/signin">Sign in</Button>
      ) : trouble === "gone" ? (
        <Button kind="soft" to="/shop">
          Go to the shop
        </Button>
      ) : (
        <Button kind="soft" onPress={again} busy={busy}>
          Try again
        </Button>
      )}
    </Card>
  );
}
