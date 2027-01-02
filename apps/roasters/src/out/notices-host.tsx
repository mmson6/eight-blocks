import { getRoast, getToday } from "@eightblocks/contracts";
import { answerOf } from "@eightblocks/phone/api/query";
import { OpensItself, useGo } from "@eightblocks/phone/kit/go";
import { say } from "@eightblocks/phone/kit/say";
import { useMe } from "@eightblocks/phone/me/me";
import { prepareNotices, type Tapped, useArrivals, useTaps } from "@eightblocks/phone/platform/notices";
import type { Href } from "expo-router";
import { useCallback, useEffect } from "react";
import { useOpensBeside } from "../kit/beside";
import { shopIn, toOurs } from "../links";
import { paths } from "../paths";
import { askPulse } from "../shop/pulse";
import { useWhether } from "../shop/shop";
import { useGoesWithThem, workFor } from "../shop/whose";
import { tap } from "../taps/queue";
import { handOver, whyNot } from "../taps/use-tap";
import { answerTheTablet } from "./notice-answers";
import { NOTICE_BUTTONS, NOTICE_TOPICS } from "./notice-buttons";
import { registerPhone } from "./this-phone";

/** Stands once in the app: it tells our server where this phone is, and opens what somebody has pressed. */
export function NoticesHost() {
  const beside = useOpensBeside(false);
  return (
    <OpensItself value={beside}>
      <Hears />
    </OpensItself>
  );
}

function Hears() {
  const go = useGo();
  const id = useMe()?.email;
  const { shop } = useWhether();
  useGoesWithThem();
  useEffect(() => {
    prepareNotices({ buttons: NOTICE_BUTTONS, topics: NOTICE_TOPICS }).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (id) registerPhone("quietly").catch(() => undefined);
  }, [id]);
  useTaps(useCallback((t: Tapped) => void follow(t, go), [go]));
  // What it is about has changed, so nobody waits for the next turn.
  useArrivals(
    useCallback(() => {
      if (shop) void askPulse(shop);
    }, [shop]),
  );
  return null;
}

/** A tap on a notice, or on a button that opens the app: it does what stands on it, and shows the page where that can be taken back. */
async function follow(t: Tapped, go: (to: Href) => void): Promise<void> {
  const shop = shopIn(t.opens);
  if (!shop) return go(paths.today);
  workFor(shop);
  void askPulse(shop);
  const on = t.data.on ?? "";
  const numbers = (t.data.orders ?? "").split(" ").filter(Boolean);
  const [first] = numbers;
  switch (t.button) {
    case "hand_over": {
      if (!first) break;
      const page = numbers.length > 1 ? paths.both(numbers) : paths.order(first);
      // Some shops want the code each time. Then nobody has shown one yet, and their page asks for it.
      const day = await answerOf(getToday, { params: { shop } }, 600).catch(() => null);
      if (day?.needsCode) return go(page);
      const says = await tap(shop, handOver(numbers));
      if (says.is === "no") say(whyNot(says.code));
      return go(page);
    }
    case "closed_today":
      return go(paths.otherHours(undefined, "closed"));
    case "only_some":
      return go(paths.allRoasted(on));
    case "all_roasted": {
      const plan = await answerOf(getRoast, { params: { shop, on } }, 0).catch(() => null);
      const says = plan && (await tap(shop, { what: "roasted", roast: plan.id, products: null, on }));
      return go(!says || says.is === "no" ? paths.allRoasted(on) : paths.roasted(on));
    }
    case "all_ready": {
      if (!first) break;
      const says = await tap(shop, { what: "ready", numbers });
      say(
        says.is === "no"
          ? whyNot(says.code)
          : numbers.length === 1
            ? "One person hears it right away."
            : "They hear it right away.",
      );
      return go(paths.today);
    }
    case "yes":
    case "no":
      await answerTheTablet(t).catch(() => undefined);
      void askPulse(shop);
      return;
  }
  go(toOurs(t.opens, shop));
}
