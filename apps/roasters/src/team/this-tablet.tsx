import { type DevicePlace, setThisDevice, type WhenHere } from "@eightblocks/contracts";
import { ITS_ME_MINUTES } from "@eightblocks/core/live";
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
import { useMayNotify } from "@eightblocks/phone/me/phone";
import * as w from "@eightblocks/words";
import type { Href } from "expo-router";
import { Linking } from "react-native";
import { Tile } from "../kit/parts";
import { registerPhone } from "../out/this-phone";
import { paths } from "../paths";
import { useOffers } from "../shop/offers";
import { askPulse, serverNow } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { Acting } from "./acting";

/** On the button that opens it: where this tablet stands. */
export const placeWord = (place: DevicePlace | null): string =>
  ({ counter: "Counter", roaster: "Roaster", packing: "Packing", all: "Shop" })[place ?? "all"];
export const WHEN_HERE: Readonly<
  Record<WhenHere, { readonly short: string; readonly name: string; readonly sub?: string }>
> = {
  until_tap: { short: "Rings", name: "Ring until somebody taps", sub: "Every 15 seconds, four times" },
  once: { short: "Rings once", name: "Ring once" },
  show: { short: "Shows it", name: "Only show it", sub: "The screen takes the color of the coffee" },
  nothing: { short: "Not here", name: "Not on this one" },
};

/** A phone of the shop rings with its notices, like the phones of the team. So it says whether it may. */
function Rings() {
  const [may, look] = useMayNotify();
  const { busy, wrong, run } = usePress();
  if (may === null) return null;
  return (
    <>
      <Row
        picture={<Tile icon={may === "yes" ? "bell" : "bellOff"} shade={may === "yes" ? "gray" : "amber"} />}
        title={may === "yes" ? "It rings when somebody is here" : "It does not ring"}
        sub={may === "yes" ? "As loud as this phone is set" : "Tap here, and allow its notices"}
        busy={busy}
        {...(may === "yes"
          ? {}
          : {
              onPress: () =>
                void run(async () => {
                  if (may === "no") await Linking.openSettings();
                  else await registerPhone("ask");
                }).then(look),
            })}
      />
      {wrong ? <Wrong>{wrong}</Wrong> : null}
    </>
  );
}

/** Behind the word "Counter": what this tablet does, for everybody on the shift (roasters 12.15). A phone of the shop has no place (rule 86). */
export function ThisTablet({ onOpen }: { readonly onOpen?: () => void }) {
  const { shop, work } = useShop();
  const tablet = useTablet();
  const go = useGo();
  const { busy, wrong, run } = usePress();
  const { pickup } = useOffers();
  if (!tablet) return null;
  const isQuiet = tablet.quietUntil !== null && Date.parse(tablet.quietUntil) > serverNow();
  const open = (to: Href) => () => {
    onOpen?.();
    go(to);
  };
  const isPhone = tablet.kind === "phone";
  const what = isPhone ? "phone" : "tablet";
  return (
    <Box gap={12}>
      <Box row gap={12} px={4} pb={2}>
        <Tile icon={what} shade="blue" size={48} />
        <Box flex>
          <T k="card">{isPhone ? "The shop’s phone" : w.DEVICE_PLACES[tablet.place ?? "all"]}</T>
          <T k="small" tone="soft">
            {`${isPhone ? "" : `${w.shortShop(work.name)}’s tablet. `}It works as staff`}
          </T>
        </Box>
      </Box>
      {tablet.acts ? (
        <Box row>
          <Acting {...tablet.acts} />
        </Box>
      ) : null}
      <Rows inset={62}>
        {isPhone ? (
          <Rings />
        ) : (
          <>
            <Row
              picture={<Tile icon="pin" />}
              title="Where it is"
              end={placeWord(tablet.place)}
              onPress={open(paths.place)}
            />
            <Row
              picture={<Tile icon="people" />}
              title={pickup ? "When somebody is here" : "Its sound, and its screen"}
              end={pickup ? WHEN_HERE[tablet.whenHere].short : undefined}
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
          </>
        )}
        <Row picture={<Tile icon="printer" />} title="Printers" onPress={open(paths.shopAt("printers"))} />
      </Rows>
      {wrong ? <Wrong>{wrong}</Wrong> : null}
      <Box row gap={10}>
        {pickup ? (
          <Button kind="soft" small flex icon="clock" onPress={open(paths.otherHours(undefined, "closes"))}>
            Close early today
          </Button>
        ) : null}
        <Button kind="soft" small flex icon="qr" onPress={open(paths.shopAt("qr"))}>
          QR code
        </Button>
      </Box>
      <Rows inset={62}>
        {tablet.acts ? null : (
          <Row
            picture={<Tile icon="person" />}
            title="It is me"
            sub={`For numbers and prices, ${w.minutesLong(ITS_ME_MINUTES)}`}
            onPress={open(paths.itsMe)}
          />
        )}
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
