import { getRoastDays, getShopMenu, listShopDevices, resumeShop, type Work } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import type { IconName } from "@eightblocks/phone/kit/icon";
import { CARD_ROUND, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import type { Href } from "expo-router";
import { type ComponentType, useState } from "react";
import { MyPicture } from "../kit/bars";
import { SpotIs, useChosenInside, useFirstTab } from "../kit/beside";
import { useNow } from "../kit/clock";
import { ListColumn, Split } from "../kit/in-tab";
import { Pane } from "../kit/pane";
import { Dot, Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { SharedWeekPage } from "../numbers/shared-week";
import { type PageOfShop, paths } from "../paths";
import { useOffers } from "../shop/offers";
import { serverNow } from "../shop/pulse";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { useWork } from "../today/work";
import { AlertsPage } from "./alerts";
import { DaysOffPage } from "./days-off";
import { HelpPage } from "./help";
import { initials } from "./initials";
import { MePage } from "./me";
import { PausePage } from "./pause";
import { PickupPage } from "./pickup";
import { PrintersPage } from "./printers";
import { SignThisOutPage } from "./sign-this-out";
import { TabletsPage } from "./tablets";
import { TeamPage } from "./team";

// Behind the name of the shop: everything that is not the work of the day (roasters 8). A phone shows a list, and each line opens a page. A
// tablet shows the page beside the list.

/** `about`: which answer is open, on the page with the answers. */
type SubPage = ComponentType<{ readonly about?: string }>;
const PAGES = {
  pause: PausePage,
  "days-off": DaysOffPage,
  pickup: PickupPage,
  team: TeamPage,
  tablets: TabletsPage,
  alerts: AlertsPage,
  help: HelpPage,
  printers: PrintersPage,
  review: SharedWeekPage,
  "sign-out": SignThisOutPage,
  me: MePage,
} as const satisfies Readonly<Record<Exclude<PageOfShop, "qr">, SubPage>>;
type PageName = keyof typeof PAGES;
const isPage = (name: string): name is PageName => name in PAGES;

type Line = {
  readonly icon: IconName;
  readonly title: string;
  readonly end?: string | undefined;
  readonly sub?: string | undefined;
} & (
  | { readonly key: PageOfShop; readonly to?: undefined }
  /** One that has no page here: the plan of the roasts, the website. */
  | { readonly key: string; readonly to: Href }
);

/** Takes orders, or why not. */
export function stateOf(work: Work): {
  readonly is: "on" | "off" | "soon" | "over";
  readonly says: string;
} {
  if (work.status === "offboarded" || work.leaving?.isOver) return { is: "over", says: "Closed here" };
  if (work.status === "page_only" || work.status === "onboarding")
    return { is: "soon", says: "Takes no orders yet" };
  if (work.takesOrders) return { is: "on", says: "Takes orders" };
  if (work.heldBecause)
    return { is: "off", says: `No new orders: ${w.goesOn(w.HELD_WHY[work.heldBecause] ?? "stopped by us")}` };
  return {
    is: "off",
    says: work.pausedUntil ? `No new orders until ${w.monthDay(work.pausedUntil)}` : "No new orders",
  };
}

/** What stands behind the name of the shop, for this person on this device. */
function useLines(): readonly (readonly Line[])[] {
  const { shop, work, leads, worksThere, role } = useShop();
  const isShops = useTablet() !== null;
  const isPhone = useShape() === "phone";
  const { day } = useWork();
  const menu = useAsk(getShopMenu, { params: { shop } }, { keep: true, fresh: 60 }).data;
  const days = useAsk(getRoastDays, { params: { shop } }, { keep: true, fresh: 60, when: leads }).data;
  const devices = useAsk(listShopDevices, { params: { shop } }, { keep: true, fresh: 60, when: leads }).data;
  const { pickup } = useOffers();
  const closes = day.data?.closing?.at;
  const off = days?.daysOff.find((d) => d.until >= work.today);
  const only = (when: boolean, line: Line): readonly Line[] => (when ? [line] : []);
  return [
    [
      ...only(leads && !isPhone, {
        key: "pause",
        icon: "pause",
        title: "Orders",
        end: stateOf(work).is === "on" ? "On" : "Off",
      }),
      ...only(leads, {
        key: "days-off",
        icon: "sun",
        title: "Days off",
        end: off ? w.days(off.from, off.until) : days ? "None" : undefined,
      }),
      ...only(leads, {
        key: "pickup",
        icon: "clock",
        title: "Pickup",
        end: !pickup ? "Off" : closes ? `Until ${w.time(closes, work.timeZone)}` : undefined,
      }),
      ...only(worksThere, {
        key: "roast-days",
        icon: "calendar",
        title: "Roast days",
        end: menu?.roastDays.length
          ? w.WEEK_DAYS.filter((d) => menu.roastDays.includes(d))
              .map(w.weekdayShort)
              .join(", ")
          : undefined,
        to: paths.roastDays,
      }),
    ],
    [
      ...only(role === "owner" && !isShops, {
        key: "team",
        icon: "people",
        title: "Team",
        end: menu ? w.count(menu.team, "person", "people") : undefined,
      }),
      ...only(leads, {
        key: "tablets",
        icon: "tablet",
        title: "Tablets",
        end: devices ? String(devices.devices.length) : undefined,
      }),
      ...only(worksThere && !isPhone && !isShops, { key: "alerts", icon: "bell", title: "Alerts" }),
      ...only(worksThere, { key: "printers", icon: "printer", title: "Printers" }),
    ],
    [
      ...only(worksThere, {
        key: "problems",
        icon: "warning",
        title: isShops ? "Questions" : "Problems",
        end: work.waiting > 0 ? `${work.waiting} waiting` : undefined,
        to: paths.problems,
      }),
      // Whoever leads the shop has it in the tab Numbers.
      ...only(role === "staff" && work.seesReview && !isShops, {
        key: "review",
        icon: "chart",
        title: "The Monday review",
      }),
      { key: "qr", icon: "qr", title: "QR code", to: paths.shopAt("qr") },
      ...only(!isShops && role !== "staff", {
        key: "more",
        icon: "globe",
        title: "Everything else",
        sub: !isPhone
          ? undefined
          : worksThere
            ? "Tax, set-up, imports, wholesale, news"
            : "Tax, plans, costs, and invoices",
        to: paths.web("/menu"),
      }),
      ...only(!isPhone, { key: "help", icon: "help", title: "Help" }),
      ...only(work.others && !isShops, {
        key: "another",
        icon: "repeat",
        title: "Another shop",
        to: paths.which,
      }),
    ],
  ];
}

/** The shop, from its name (8.1). */
export function ShopPage() {
  return useShape() === "phone" ? <OnPhone /> : <OnTablet first={null} />;
}
export function ShopSubPage({ page = "", about }: { readonly page?: string; readonly about?: string }) {
  const isPhone = useShape() === "phone";
  const name = isPage(page) ? page : "help";
  const Of: SubPage = PAGES[name];
  const more = about ? { about } : {};
  return isPhone ? <Of {...more} /> : <OnTablet key={name} first={name} {...more} />;
}
export const MyPage = () => <ShopSubPage page="me" />;

function OnPhone() {
  const { work, leads, worksThere } = useShop();
  const { c } = useLook();
  const { day } = useWork();
  const lines = useLines();
  const { pickup } = useOffers();
  useNow(60_000);
  const closes = day.data?.closing?.at;
  const isOpen = closes !== undefined && Date.parse(closes) > serverNow();
  return (
    <Pane
      leave="close"
      home={paths.today}
      gap={12}
      head={
        <Box row gap={14} pb={4}>
          <Box w={60} h={60} round={18} bg={c.blue} at="center" spread="center">
            <T k="h2" color={c.onBlue} maxFontSizeMultiplier={1}>
              {initials(w.shortShop(work.name))}
            </T>
          </Box>
          <Box flex gap={1}>
            <T k="h2">{work.name}</T>
            <T k="small" tone="soft">
              {!worksThere
                ? "You see the numbers"
                : !pickup
                  ? "It sends boxes"
                  : closes
                    ? `${isOpen ? "Open today until" : "Closed since"} ${w.time(closes, work.timeZone)}`
                    : "Closed today"}
            </T>
          </Box>
        </Box>
      }
    >
      {leads ? <State /> : null}
      {lines.map((some) =>
        some.length > 0 ? (
          <Rows key={some[0]?.key} inset={62}>
            {some.map((l) => (
              <Row
                key={l.key}
                title={l.title}
                sub={l.sub}
                end={l.end}
                picture={<Tile icon={l.icon} />}
                to={l.to === undefined ? paths.shopAt(l.key) : l.to}
              />
            ))}
          </Rows>
        ) : null,
      )}
    </Pane>
  );
}
/** Whether it takes orders, and the button that changes it. */
function State() {
  const { shop, work } = useShop();
  const { c } = useLook();
  const { busy, wrong, run } = usePress();
  const state = stateOf(work);
  const isPaused = state.is === "off" && !work.heldBecause;
  const resume = () =>
    run(async () => {
      await ask(resumeShop, { params: { shop } });
      await renewWork();
      say("Orders are on again.");
    });
  return (
    <>
      <Box px={16} py={10} bg={c.card} round={CARD_ROUND} gap={10}>
        <Box row gap={12} style={{ minHeight: 38 }}>
          <Dot color={state.is === "on" ? c.green : state.is === "off" ? "#D98A1F" : c.ring} />
          <T k="row" w={600} flex>
            {state.says}
          </T>
          {state.is === "on" ? (
            <Button kind="soft" small narrow to={paths.shopAt("pause")}>
              Pause
            </Button>
          ) : isPaused ? null : (
            <Button kind="soft" small narrow to={paths.web("/")}>
              See why
            </Button>
          )}
        </Box>
        {isPaused ? (
          <Box row gap={8}>
            <Button small flex busy={busy} onPress={() => void resume()}>
              Turn on
            </Button>
            <Button kind="soft" small flex to={paths.shopAt("pause")}>
              Change the day
            </Button>
          </Box>
        ) : null}
      </Box>
      <Wrong>{wrong}</Wrong>
    </>
  );
}

function OnTablet({ first, about }: { readonly first: PageName | null; readonly about?: string }) {
  const { work, leads } = useShop();
  const isShops = useTablet() !== null;
  const lines = useLines();
  const go = useGo();
  const start = first ?? (leads ? "pickup" : "help");
  const [open, setOpen] = useState<PageName>(start);
  useChosenInside(useFirstTab(), open === start ? null : paths.shopAt(open));
  const Of: SubPage = PAGES[open];
  return (
    <Split
      list={
        <ListColumn>
          {lines.map((some) =>
            some.length > 0 ? (
              <Rows key={some[0]?.key} inset={62}>
                {some.map((l) => (
                  <Row
                    key={l.key}
                    title={l.title}
                    end={l.end}
                    picture={<Tile icon={l.icon} />}
                    {...(isPage(l.key)
                      ? { onPress: () => setOpen(l.key as PageName), shown: open === l.key }
                      : { onPress: () => l.to && go(l.to), shown: false })}
                  />
                ))}
              </Rows>
            ) : null,
          )}
          {isShops ? null : (
            <Rows inset={62}>
              <Row
                title={work.me.name}
                sub={`You. ${w.ROLE_NAMES[work.role]}`}
                picture={<MyPicture name={work.me.name} size={36} />}
                onPress={() => setOpen("me")}
                shown={open === "me"}
              />
            </Rows>
          )}
        </ListColumn>
      }
    >
      <SpotIs value={{ how: "beside", leave: null, close: () => undefined }}>
        <Of key={open} {...(about && open === first ? { about } : {})} />
      </SpotIs>
    </Split>
  );
}
