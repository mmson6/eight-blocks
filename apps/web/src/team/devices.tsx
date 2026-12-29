"use client";

import {
  addShopDevice,
  type DevicePlace,
  getAskingDevice,
  letItRing,
  type ShopDevice,
  setShopDevice,
  signOutDevice,
  type WhenHere,
} from "@eightblocks/contracts";
import {
  Button,
  Field,
  Lined,
  Muted,
  Note,
  P,
  Row,
  Select,
  SmallTitle,
  Stack,
  State,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

const PLACES: readonly { readonly value: DevicePlace; readonly label: string }[] = [
  { value: "counter", label: "At the counter" },
  { value: "roaster", label: "Beside the roaster" },
  { value: "packing", label: "At the packing table" },
  { value: "all", label: "One tablet for everything" },
];
const WHEN_HERE: readonly { readonly value: WhenHere; readonly label: string }[] = [
  { value: "until_tap", label: "Ring until somebody taps" },
  { value: "once", label: "Ring once" },
  { value: "show", label: "Only show it" },
  { value: "nothing", label: "Nothing" },
];
const MINUTE = 60_000;

/** "iPad, charging. Heard from it a minute ago" */
function howItIs(d: ShopDevice, now: string, timeZone: string, today: string): string {
  const power = d.isCharging
    ? "charging"
    : d.battery === null
      ? null
      : `${d.battery}% battery${d.battery <= 20 ? ", please charge it" : ""}`;
  const seen = d.seenAt
    ? Date.parse(now) - Date.parse(d.seenAt) < 2 * MINUTE
      ? "Heard from it a minute ago"
      : `Silent since ${w.dayAndTime(d.seenAt, timeZone, today)}`
    : "Not heard from it yet";
  return `${[d.model, power].filter(Boolean).join(", ")}. ${seen}`;
}

const isSilent = (d: ShopDevice, now: string): boolean =>
  d.seenAt === null || Date.parse(now) - Date.parse(d.seenAt) > 5 * MINUTE;

/** The tablets and phones that belong to the shop, and not to a person (roasters 8.10). */
export function Devices({
  shop,
  devices,
  now,
  today,
  timeZone,
}: {
  readonly shop: string;
  readonly devices: readonly ShopDevice[];
  readonly now: string;
  readonly today: string;
  readonly timeZone: string;
}) {
  return (
    <Stack gap={28} className="narrow-tool">
      <P>
        They belong to the shop, not to a person. They work as staff: no amounts, no prices, no numbers. And
        they stay when somebody leaves. If the one at the counter is silent while you are open, the phones of
        your team ring instead.
      </P>
      {devices.map((d) => (
        <Device key={d.id} shop={shop} device={d} now={now} today={today} timeZone={timeZone} />
      ))}
      <AddDevice shop={shop} />
    </Stack>
  );
}

function Device({
  shop,
  device: d,
  now,
  today,
  timeZone,
}: {
  readonly shop: string;
  readonly device: ShopDevice;
  readonly now: string;
  readonly today: string;
  readonly timeZone: string;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const [rang, setRang] = useState(false);
  const [sure, setSure] = useState(false);
  const params = { shop, id: d.id };
  const set = (body: { place?: DevicePlace; whenHere?: WhenHere }) =>
    run(async () => {
      await askApi(setShopDevice, { params, body });
      router.refresh();
    });
  const trouble = isSilent(d, now)
    ? "Silent"
    : d.canRing === false
      ? "Too quiet to ring"
      : d.quietUntil && d.quietUntil > now
        ? `Quiet until ${w.time(d.quietUntil, timeZone)}`
        : null;
  return (
    <Lined as="section">
      <Stack gap={14}>
        <Row between align="baseline" gap={12} wrap>
          <SmallTitle as="h2">{d.name}</SmallTitle>
          {trouble ? <State tone="look">{trouble}</State> : <State tone="good">It rings</State>}
        </Row>
        <Muted as="p">{howItIs(d, now, timeZone, today)}</Muted>
        {d.soundGoesTo ? (
          <Text as="p" size={15}>
            Its sound goes to “{d.soundGoesTo}”, and not to its own speaker.
          </Text>
        ) : null}
        <Select
          label="Where is it?"
          value={d.place ?? ""}
          onChange={(e) => e.target.value && void set({ place: e.target.value as DevicePlace })}
          options={[...(d.place ? [] : [{ value: "", label: "Nobody has said it yet" }]), ...PLACES]}
        />
        <Select
          label="When somebody is at the counter"
          value={d.whenHere}
          onChange={(e) => void set({ whenHere: e.target.value as WhenHere })}
          options={WHEN_HERE}
        />
        <Row gap={10} wrap>
          <Button
            look="second"
            small
            busy={busy}
            aria-label={`Let it ring now, ${d.name}`}
            onClick={() =>
              run(async () => {
                await askApi(letItRing, { params });
                setRang(true);
              })
            }
          >
            Let it ring now
          </Button>
          <Button
            look={sure ? "danger" : "quiet"}
            small
            busy={busy}
            aria-label={`${sure ? "Yes, sign it out" : "Sign it out"}, ${d.name}`}
            onClick={() => {
              if (!sure) return setSure(true);
              void run(async () => {
                await askApi(signOutDevice, { params });
                router.refresh();
              });
            }}
          >
            {sure ? "Yes, sign it out" : "Sign it out"}
          </Button>
        </Row>
        <div role="status">
          {rang ? <Text size={15}>It rings within ten seconds. Do you hear it?</Text> : null}
          {sure ? <Text size={15}>It forgets every name on it, and has to be added again.</Text> : null}
        </div>
        <Wrong>{wrong}</Wrong>
      </Stack>
    </Lined>
  );
}

const codeIn = (typed: string): string =>
  typed
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);

/** Six letters and numbers from the screen of the new tablet. Whoever scans its square code comes to a page of its own. */
function AddDevice({ shop }: { readonly shop: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const { wrong, setWrong } = useCall();
  const go = (event: FormEvent) => {
    event.preventDefault();
    if (code.length !== 6) return setWrong("The code on the tablet has six letters and numbers.");
    router.push(paths.tablet(code, shop));
  };
  return (
    <Lined as="section">
      <form onSubmit={go} noValidate className="stack" style={{ gap: 14 }}>
        <SmallTitle as="h2">Add a tablet</SmallTitle>
        <P size={16}>
          Get “Eight Blocks for Roasteries” on it and open it. It shows a code. Scan it with your phone, or
          type it here. An iPad from 2017 is new enough, and a phone can do it, too.
        </P>
        <Row gap={12} align="end" wrap>
          <Field
            label="The code on its screen"
            value={code}
            wrong={wrong}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            onChange={(e) => {
              setCode(codeIn(e.target.value));
              setWrong("");
            }}
          />
          <Button type="submit" look="second">
            Go on
          </Button>
        </Row>
      </form>
    </Lined>
  );
}

const nameOf = (d: Asking): string =>
  d.model.trim() || (d.kind === "tablet" ? "tablet" : d.platform === "ios" ? "iPhone" : "phone");
type Asking = {
  readonly kind: "tablet" | "phone";
  readonly platform: "ios" | "android";
  readonly model: string;
};

/** “Add this iPad to Blue Door?” (roasters 8.14) */
export function LetItIn({
  code,
  shops,
}: {
  readonly code: string;
  /** Those that this person leads. */
  readonly shops: readonly { readonly slug: string; readonly name: string }[];
}) {
  const router = useRouter();
  const [shop, setShop] = useState(shops[0]?.slug ?? "");
  const [device, setDevice] = useState<Asking | null | "gone">(null);
  const { busy, wrong, run } = useCall();
  const chosen = shops.find((s) => s.slug === shop);
  useEffect(() => {
    let over = false;
    askApi(getAskingDevice, { params: { shop, code } })
      .then((d) => !over && setDevice(d))
      .catch(() => !over && setDevice("gone"));
    return () => {
      over = true;
    };
  }, [shop, code]);
  if (device === "gone")
    return (
      <Note kind="look" title="This code does not work any more">
        <span>It counts for a few minutes. The tablet shows a new one: please scan or type that.</span>
      </Note>
    );
  if (!device || !chosen) return <Muted as="p">One moment…</Muted>;
  return (
    <Stack gap={18}>
      <Text as="h1" className="title title--tool">
        Add this {nameOf(device)} to {w.shortShop(chosen.name)}?
      </Text>
      <P>
        It works as staff: no amounts, no prices, no numbers. You can sign it out from here at any time. Next,
        it asks where it will be.
      </P>
      {shops.length > 1 ? (
        <Select
          label="Which shop?"
          value={shop}
          onChange={(e) => setShop(e.target.value)}
          options={shops.map((s) => ({ value: s.slug, label: s.name }))}
        />
      ) : null}
      <Wrong>{wrong}</Wrong>
      <Row gap={10} wrap>
        <Button
          full="phone"
          busy={busy}
          onClick={() =>
            run(
              async () => {
                await askApi(addShopDevice, { params: { shop }, body: { code } });
                router.push(paths.shop(shop, "team/devices"));
              },
              (error) =>
                error.code === "too_late" || error.code === "not_found"
                  ? "This code does not work any more. The tablet shows a new one."
                  : null,
            )
          }
        >
          Yes, add it
        </Button>
        <Button look="second" full="phone" onClick={() => router.push(paths.shop(shop, "team/devices"))}>
          No
        </Button>
      </Row>
    </Stack>
  );
}
