import * as w from "@eightblocks/words";
import type { UseQueryResult } from "@tanstack/react-query";
import type { Href } from "expo-router";
import { createContext, type ReactNode, use, useEffect, useState } from "react";
import { ApiError } from "../api/ask";
import { useLook } from "../look/look";
import { byOs } from "../look/os";
import { useWho } from "../me/me";
import { now, zoneHere } from "../platform/now";
import { Box } from "./box";
import { Button } from "./button";
import { Icon } from "./icon";
import { Shape } from "./marks";
import { usePages } from "./pages";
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
  needs,
  children,
}: {
  readonly of: UseQueryResult<T, Error>;
  /** "The shop": who needs a signal, if there is none and nothing was saved. */
  readonly needs?: string;
  /** What stands there while it loads. */
  readonly shape?: ReactNode;
  /** Its own words when it does not exist. */
  readonly gone?: ReactNode;
  readonly children: (data: T) => ReactNode;
}) {
  if (of.data !== undefined)
    return (
      <>
        <StaleLine of={of} />
        {children(of.data)}
      </>
    );
  if (of.isPending && of.fetchStatus === "idle" && !of.isError) return <UntilWeKnowWho shape={shape} />;
  if (of.isPending && of.fetchStatus !== "paused" && !of.isError) return shape ?? <Waiting />;
  const trouble = of.isError ? troubleOf(of.error) : "no_signal";
  if (trouble === "gone" && gone) return gone;
  return (
    <TroubleCard
      trouble={trouble}
      title={trouble === "no_signal" && needs ? w.needsSignal(needs) : undefined}
      again={() => void of.refetch()}
      busy={of.isFetching}
    />
  );
}

/** A page about one person asks for nothing before we know who it is (`when: Boolean(me)`). So it waits for that. */
function UntilWeKnowWho({ shape }: { readonly shape: ReactNode }) {
  const who = useWho();
  return who.data === undefined ? <NeedsItOnce of={who} shape={shape} /> : (shape ?? <Waiting />);
}

const AGAIN_MS = 15_000;
/**
 * The first answer on this device, or the first one after an update that changed our answers: nothing is kept here. If it does not come, this
 * says why. It asks again by itself, because a tablet that was updated at night stands there alone in the morning.
 */
export function NeedsItOnce({
  of,
  shape,
}: {
  readonly of: UseQueryResult<unknown, Error>;
  readonly shape?: ReactNode;
}) {
  const { refetch } = of;
  const now = of.isError ? troubleOf(of.error) : of.fetchStatus === "paused" ? "no_signal" : null;
  // While it asks once more the words stay.
  const [trouble, setTrouble] = useState(now);
  if (now !== null && now !== trouble) setTrouble(now);
  const isWrong = trouble !== null;
  useEffect(() => {
    if (!isWrong) return;
    const again = setInterval(() => void refetch(), AGAIN_MS);
    return () => clearInterval(again);
  }, [isWrong, refetch]);
  const once = usePages().trouble?.once ?? "Then your orders, pickup code and shelf open without one, too.";
  if (trouble === null) return shape ?? <Waiting />;
  return (
    <TroubleCard
      trouble={trouble}
      {...(trouble === "no_signal"
        ? { title: "This needs a signal once.", text: once }
        : trouble === "down"
          ? { text: "We are down for a moment, and nothing is lost. This tries again by itself." }
          : {})}
      again={() => void refetch()}
      busy={of.isFetching}
    />
  );
}

/** The app says it above the list already, with more words than this line has. */
export const SaidAbove = createContext(false);

/** "No signal. Showing what we saved at 9:40" (App 10.1). Nothing stands there as long as the page is right. */
export function StaleLine({ of }: { readonly of: UseQueryResult<unknown, Error> }) {
  const { c } = useLook();
  const isSaid = use(SaidAbove);
  const isPaused = of.fetchStatus === "paused";
  const trouble = of.isError ? troubleOf(of.error) : isPaused ? "no_signal" : null;
  if (isSaid || of.data === undefined || (trouble !== "no_signal" && trouble !== "down")) return null;
  const at = new Date(of.dataUpdatedAt).toISOString();
  const zone = zoneHere();
  const saved =
    w.dayAt(at, zone) === w.dayAt(now().toISOString(), zone)
      ? `at ${w.time(at, zone)}`
      : w.day(w.dayAt(at, zone));
  return (
    <Box row gap={10} px={14} py={10} round={byOs(20, 14)} bg={c.fill} accessibilityRole="alert">
      <Icon name={trouble === "down" ? "warning" : "noSignal"} size={20} />
      <T k="small" w={600} flex>
        {`${trouble === "down" ? "We are closed for a moment" : "No signal"}. Showing what we saved ${saved}`}
      </T>
    </Box>
  );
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
  gone: ["This is not here anymore.", "The link is old, or it belongs to another account."],
  sign_in: ["Sign in to see this.", "Your orders and points are in your account."],
  ours: ["This did not load.", "That is our mistake, and we already know about it."],
};

const SHOP = { name: "Go to the shop", to: "/shop" } as const;
export function TroubleCard({
  trouble,
  title,
  text,
  again,
  busy = false,
  goes,
  alone = false,
}: {
  readonly trouble: Trouble;
  readonly title?: string | undefined;
  readonly text?: string | undefined;
  readonly again: () => void;
  readonly busy?: boolean;
  /** Where somebody goes on who came to something that is gone. */
  readonly goes?: { readonly name: string; readonly to: Href };
  /** Nothing around it leads on, so it says where to go, too. */
  readonly alone?: boolean;
}) {
  const words = usePages().trouble;
  const [says, more] = words?.says[trouble] ?? SAYS[trouble];
  const on = goes ?? words?.goes ?? SHOP;
  return (
    <Card gap={12}>
      {trouble === "no_signal" ? <Icon name="noSignal" size={36} stroke={1.7} /> : null}
      <T k="heroSmall">{title ?? says}</T>
      <T k="body" tone="soft">
        {text ?? more}
      </T>
      {trouble === "sign_in" ? (
        <Button to={words?.signIn ?? "/signin"}>Sign in</Button>
      ) : trouble === "gone" ? (
        <Button kind="soft" to={on.to}>
          {on.name}
        </Button>
      ) : (
        <>
          <Button kind="soft" onPress={again} busy={busy}>
            Try again
          </Button>
          {alone ? (
            <Button kind="plain" to={on.to}>
              {on.name}
            </Button>
          ) : null}
        </>
      )}
    </Card>
  );
}
