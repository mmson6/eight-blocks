import { type DevicePlace, setThisDevice, type WhenHere } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Page } from "@eightblocks/phone/kit/page";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import type { Href } from "expo-router";
import { Tile } from "../kit/parts";
import { paths } from "../paths";
import { askPulse, serverNow } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { Acting } from "./acting";

/** On the button that opens it: where this tablet stands. */
export const placeWord = (place: DevicePlace | null): string =>
  ({ counter: "Counter", roaster: "Roaster", packing: "Packing", all: "Shop" })[place ?? "all"];
export const PLACE_NAMES: Readonly<Record<DevicePlace, string>> = {
  counter: "At the counter",
  roaster: "Beside the roaster",
  packing: "At the packing table",
  all: "One for everything",
};
export const WHEN_HERE: Readonly<
  Record<WhenHere, { readonly short: string; readonly name: string; readonly sub?: string }>
> = {
  until_tap: { short: "Rings", name: "Ring until somebody taps", sub: "Every 15 seconds, four times" },
  once: { short: "Rings once", name: "Ring once" },
  show: { short: "Shows it", name: "Only show it", sub: "The screen takes the color of the coffee" },
  nothing: { short: "Not here", name: "Not on this one" },
};

/** Behind the word "Counter": what this tablet does, for everybody on the shift (roasters 12.15). */
export function ThisTablet({ onOpen }: { readonly onOpen?: () => void }) {
  const { shop, work } = useShop();
  const tablet = useTablet();
  const go = useGo();
  const { busy, wrong, run } = usePress();
  if (!tablet) return null;
  const isQuiet = tablet.quietUntil !== null && Date.parse(tablet.quietUntil) > serverNow();
  const open = (to: Href) => () => {
    onOpen?.();
    go(to);
  };
  const what = tablet.kind === "phone" ? "phone" : "tablet";
  return (
    <Box gap={12}>
      <Box row gap={12} px={4} pb={2}>
        <Tile icon={tablet.kind === "phone" ? "phone" : "tablet"} shade="blue" size={48} />
        <Box flex>
          <T k="card">{PLACE_NAMES[tablet.place ?? "all"]}</T>
          <T k="small" tone="soft">
            {`${w.shortShop(work.name)}’s ${what}. It works as staff`}
          </T>
        </Box>
      </Box>
      <Rows inset={62}>
        <Row
          picture={<Tile icon="pin" />}
          title="Where it is"
          end={placeWord(tablet.place)}
          onPress={open(paths.place)}
        />
        <Row
          picture={<Tile icon="people" />}
          title="When somebody is here"
          end={WHEN_HERE[tablet.whenHere].short}
          onPress={open(paths.ring)}
        />
        <Row
          picture={<Tile icon="bellOff" />}
          title="Quiet for an hour"
          sub={
            isQuiet
              ? `Until ${w.time(tablet.quietUntil ?? "", work.timeZone)}`
              : "For a tasting or live music"
          }
          control={
            <Switch
              label="Quiet for an hour"
              on={isQuiet}
              off={busy}
              onChange={(quiet) =>
                void run(async () => {
                  await ask(setThisDevice, { params: { shop }, body: { quiet } });
                  await askPulse(shop);
                })
              }
            />
          }
        />
        <Row picture={<Tile icon="printer" />} title="Printers" onPress={open(paths.shopAt("printers"))} />
      </Rows>
      {wrong ? <Wrong>{wrong}</Wrong> : null}
      <Box row gap={10}>
        <Button kind="soft" small flex icon="clock" onPress={open(paths.otherHours(undefined, "closes"))}>
          Close early today
        </Button>
        <Button kind="soft" small flex icon="qr" onPress={open(paths.shopAt("qr"))}>
          QR code
        </Button>
      </Box>
      <Rows inset={62}>
        <Row
          picture={<Tile icon="person" />}
          title="It is me"
          sub="For numbers and prices, ten minutes"
          onPress={open(paths.itsMe)}
        />
        <Row picture={<Tile icon="help" />} title="Help" onPress={open(paths.shopAt("help"))} />
        <Row
          picture={<Tile icon="signOut" />}
          title={`Sign this ${what} out`}
          sub="An owner or a manager does it on their own phone"
          onPress={open(paths.shopAt("sign-out"))}
        />
      </Rows>
    </Box>
  );
}
ThisTablet.Acting = Acting;

export function ThisTabletPage() {
  return (
    <Page home={paths.today}>
      <ThisTablet />
    </Page>
  );
}
