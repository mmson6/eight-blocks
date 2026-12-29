import type { Order } from "@eightblocks/contracts";
import { Button } from "@eightblocks/phone/kit/button";
import { Page } from "@eightblocks/phone/kit/page";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { paths } from "../paths";

/** The days for it are over, or it does not fit how the order stands. A person can still help. */
export function TooLate({ order: o, until }: { readonly order: Order; readonly until: string | null }) {
  const isOver = until !== null && until < o.today;
  return (
    <CannotNow
      order={o}
      title={isOver ? "It is a while ago" : "Not now"}
      first="write"
      text={
        isOver
          ? `By itself this works for ${w.count(o.promises.reportDays, "day")}, until ${w.day(until, o.today)}. Write to us, and a person looks at it.`
          : "Nothing of this order has left the shop yet. Write to us if something else is wrong."
      }
    />
  );
}

export function CannotNow({
  order: o,
  title,
  text,
  first,
}: {
  readonly order: Order;
  readonly title: string;
  readonly text: string;
  readonly first: "write" | "back";
}): ReactNode {
  const router = useRouter();
  const write = (
    <Button key="write" kind={first === "write" ? "main" : "soft"} to={paths.talk(o.number)}>
      Write to us
    </Button>
  );
  const back = (
    <Button
      key="back"
      kind={first === "back" ? "main" : "soft"}
      onPress={() => router.dismissTo(paths.order(o.number))}
    >
      Back to the order
    </Button>
  );
  return (
    <Page
      title={title}
      sub={`${o.shop.name}, ${o.number}`}
      home={paths.order(o.number)}
      footer={first === "write" ? [write, back] : [back, write]}
    >
      <T k="body" tone="soft">
        {text}
      </T>
    </Page>
  );
}
