"use client";

import { type EveryWeeks, lookAtRegular, type RegularOrderLook } from "@eightblocks/contracts";
import { Button, ButtonLink, Choices, Muted, Panel, Segments, Sheet, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useEffect, useState } from "react";
import { askApi, wentWrong } from "../browser/api";
import { Wrong } from "../browser/use-call";
import { paths } from "../paths";

interface Wish {
  readonly everyWeeks?: EveryWeeks;
  readonly get?: "pickup" | "shipping";
}

/** "Send it regularly" (Web 12.6): how often, on which days, and what it costs each time. Paying the first one begins it. */
export function SendRegularly({
  variantId,
  grind,
  quantity,
  signedIn,
}: {
  readonly variantId: string;
  readonly grind: string;
  readonly quantity: number;
  readonly signedIn: boolean;
}) {
  const [wish, setWish] = useState<Wish | null>(null);
  const [look, setLook] = useState<RegularOrderLook | null>(null);
  const [wrong, setWrong] = useState("");
  useEffect(() => {
    if (!wish) return;
    let gone = false;
    setWrong("");
    askApi(lookAtRegular, { query: { variantId, quantity, ...wish } }).then(
      (found) => !gone && setLook(found),
      (error) => !gone && setWrong(wentWrong(error)),
    );
    return () => {
      gone = true;
    };
  }, [wish, variantId, quantity]);

  const close = () => {
    setWish(null);
    setLook(null);
  };
  const checkout =
    look &&
    paths.checkoutRegular({
      variant: variantId,
      grind,
      quantity: String(quantity),
      every: String(look.everyWeeks),
      get: look.get,
    });
  return (
    <>
      <Button
        look="second"
        full
        busy={wish !== null && look === null && !wrong}
        onClick={() => setWish({ get: "shipping" })}
      >
        Send it regularly
      </Button>
      {look ? null : <Wrong>{wrong}</Wrong>}
      {wish && look && checkout ? (
        <Sheet title="Send it regularly" onClose={close}>
          <Choices
            name="every-weeks"
            legend="How often"
            hideLegend
            value={String(wish.everyWeeks ?? look.everyWeeks)}
            onChange={(n) => setWish({ ...wish, everyWeeks: Number(n) as EveryWeeks })}
            options={look.rhythms.map((n) => ({ value: String(n), title: w.sentence(w.everyWeeks(n)) }))}
          />
          {look.ways.length > 1 ? (
            <Segments
              label="How to get it"
              value={wish.get ?? look.get}
              onChange={(get) => setWish({ ...wish, get })}
              options={[
                { value: "pickup", label: "Pickup" },
                { value: "shipping", label: "Ship" },
              ]}
            />
          ) : null}
          <Panel>
            <Stack gap={4}>
              <Text strong>First one roasts {w.day(look.first.on, look.today)}</Text>
              <Muted size={15}>
                Then {w.nextDays(look.after)}. {w.eachTimeIs({ ...look, quantity })}.
              </Muted>
            </Stack>
          </Panel>
          <Wrong>{wrong}</Wrong>
          <ButtonLink to={signedIn ? checkout : paths.signIn(checkout)} full>
            Check out, {w.usd(look.eachCents)} each time
          </ButtonLink>
          <Muted size={14} as="p">
            {w.regularTerms({ ...look, quantity }, "your card")}
            {signedIn ? "" : " You sign in first, so you can skip or stop it whenever you like."}
          </Muted>
        </Sheet>
      ) : null}
    </>
  );
}
