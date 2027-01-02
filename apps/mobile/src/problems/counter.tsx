import type { Order } from "@eightblocks/contracts";
import { bagOf, placeOf } from "@eightblocks/core/live";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Linking } from "react-native";
import { paths } from "../paths";
import { CoffeeOf } from "./list";
import { useReport } from "./use-report";

type AtCounter = "shop_closed" | "not_ready" | "not_found" | "wrong" | "given_to_someone_else";

/** "Trouble at the counter" (App 5.44). */
export function Counter({ order: o, first }: { readonly order: Order; readonly first?: string | undefined }) {
  const router = useRouter();
  const { busy, wrong, send } = useReport(o);
  const shop = w.shortShop(o.shop.name);
  const options: readonly { readonly value: AtCounter; readonly title: string; readonly sub?: string }[] = [
    ...(placeOf(o.state).is === "ready"
      ? [
          {
            value: "shop_closed",
            title: "The door is closed",
            sub: "During the hours on their page",
          } as const,
          { value: "not_ready", title: "It is not ready", sub: "We had told you it was" } as const,
          {
            value: "not_found",
            title: "They cannot find my bag",
            sub: `We ask ${shop} right now, while you are there`,
          } as const,
        ]
      : []),
    { value: "wrong", title: "It is the wrong bag" },
    ...(bagOf(o.state) === "with_them"
      ? [
          {
            value: "given_to_someone_else",
            title: "It says picked up, but that was not me",
            sub: `They have ${w.count(o.promises.shopHours, "hour")} to answer. If they do not, you get ${w.newBags(w.bagsIn(o.items))}`,
          } as const,
        ]
      : []),
  ];
  const [picked, setPicked] = useState<AtCounter>(
    options.find((x) => x.value === first)?.value ?? options[0]?.value ?? "wrong",
  );
  const bags = o.items.reduce((n, i) => n + i.quantity, 0);
  const phone = o.shop.phone;
  return (
    <Page
      title="Trouble at the counter"
      home={paths.problem(o.number)}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button
            busy={busy}
            onPress={() =>
              picked === "wrong"
                ? router.replace(paths.problemOf(o.number, "wrong"))
                : void send({ kind: picked, bags })
            }
          >
            Send
          </Button>
        </>
      }
    >
      {o.items[0] ? <CoffeeOf order={o} item={o.items[0]} /> : null}
      <Rows>
        {options.map((x) => (
          <Row
            key={x.value}
            title={x.title}
            sub={x.sub}
            on={picked === x.value}
            onPress={() => {
              feel.tick();
              setPicked(x.value);
            }}
          />
        ))}
      </Rows>
      {phone ? (
        <Rows>
          <Row
            icon="phone"
            title="Call the shop"
            sub={w.phoneNumber(phone)}
            onPress={() => void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`)}
          />
        </Rows>
      ) : null}
      <T k="small" tone="soft">
        You never have to argue at the counter. We sort it out with the roaster.
      </T>
    </Page>
  );
}
