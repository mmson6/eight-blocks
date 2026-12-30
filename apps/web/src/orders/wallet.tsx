"use client";

import { makeGooglePass, type Order } from "@eightblocks/contracts";
import { Button, ButtonLink } from "@eightblocks/ui";
import { useEffect, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Device = "apple" | "google" | "other";
/** Only an iPhone and a Mac know what to do with Apple's card. An iPad has no Wallet, and calls itself a Mac. */
const deviceHere = (): Device => {
  const { userAgent: is, maxTouchPoints } = navigator;
  if (/iPhone/.test(is)) return "apple";
  if (/Macintosh/.test(is)) return maxTouchPoints > 1 ? "other" : "apple";
  return "google";
};

/** The pickup in the wallet of the phone (App 5.10): for people who never install our app. Which button stands here, the browser knows. */
export function IntoWallet({ order: o }: { readonly order: Pick<Order, "number" | "wallet"> }) {
  const [device, setDevice] = useState<Device>("other");
  const { busy, wrong, run } = useCall();
  useEffect(() => setDevice(deviceHere()), []);
  if (device === "apple" && o.wallet?.apple)
    return (
      <ButtonLink to={paths.order(o.number, "wallet")} look="second" outside className="grow-phone">
        Add to Apple Wallet
      </ButtonLink>
    );
  if (device !== "google" || !o.wallet?.google) return null;
  return (
    <>
      <Button
        look="second"
        className="grow-phone"
        busy={busy}
        onClick={() =>
          void run(async () => {
            const { opens } = await askApi(makeGooglePass, { params: { number: o.number } });
            window.location.assign(opens);
          })
        }
      >
        Add to Google Wallet
      </Button>
      <Wrong>{wrong}</Wrong>
    </>
  );
}
