import { Box } from "@eightblocks/phone/kit/box";
import { Icon } from "@eightblocks/phone/kit/icon";
import { transparent } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs, isIphone } from "@eightblocks/phone/look/os";
import { Glass } from "@eightblocks/phone/platform/glass";
import * as w from "@eightblocks/words";
import { type Href, usePathname, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useShown } from "../orders/shown";
import { Notices } from "../out/notices";
import { paths } from "../paths";
import { useMarks } from "../shop/marks";
import { useOffers } from "../shop/offers";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { placeWord, ThisTablet } from "../team/this-tablet";
import { pageAt } from "../where";
import { closeAll, useOpenIn } from "./beside";
import { Popover } from "./popover";
import { RAIL, TOP_BAR, useShape } from "./shape";
import { addressOf, type TabInfo, tabsOf } from "./tabs";

/** Which tab is open, and the way to another one. A second tap on the open one leads back to its beginning. */
function useTabs() {
  const { role } = useShop();
  const router = useRouter();
  const path = usePathname();
  const marks = useMarks();
  const theirs = tabsOf(role);
  const first = theirs[0]?.name ?? "index";
  const top = useOpenIn(first).at(-1);
  const isApart = top !== undefined && pageAt(top)?.place.isApart === true;
  return theirs.map((t) => {
    const isHere = path === addressOf(t.name);
    return {
      ...t,
      on: isHere && !(isApart && t.name === first),
      mark: marks[t.name] ?? 0,
      go: () => {
        if (isHere) closeAll(t.name);
        else router.navigate(addressOf(t.name) as Href);
      },
    };
  });
}

function Mark({ n, style }: { readonly n: number; readonly style?: object }) {
  const { c } = useLook();
  if (n === 0) return null;
  return (
    <Box
      at="center"
      spread="center"
      px={5}
      round={10}
      bg={c.blue}
      style={{ minWidth: 20, height: 20, ...style }}
    >
      <T k="tiny" w={700} color={c.onBlue} maxFontSizeMultiplier={1.1}>
        {String(n)}
      </T>
    </Box>
  );
}

/** The shop, and a dot that says whether it takes orders. It opens everything about the shop. */
export function ShopPill() {
  const { c, width } = useLook();
  const { work } = useShop();
  const isOff = work.status === "paused" || work.heldBecause !== null;
  const isSoon = work.status === "onboarding" || work.status === "page_only";
  const shape = useShape();
  // On a tablet it lies over the page, and what is below it can be as dark as its letters.
  const isOver = shape !== "phone";
  // The tabs of an iPad stand beside it, and on the smallest phones the signs at the right keep their room.
  const most = !isOver ? Math.min(170, width - 232) : !isIphone ? 280 : shape === "upright" ? 92 : 170;
  const says = isSoon ? "Not open yet" : isOff ? "Takes no new orders" : "Takes orders";
  return (
    <Press to={paths.shop} label={`${w.shortShop(work.name)}. ${says}. The shop`} round={24}>
      <Bar
        style={{
          height: byOs(46, 48),
          paddingHorizontal: isIphone || isOver ? 16 : 4,
          gap: 8,
          ...(!isIphone && isOver ? { backgroundColor: c.card } : {}),
        }}
      >
        {isOff ? (
          <Box w={20} h={20} round={10} bg="#D98A1F" at="center" spread="center">
            <Icon name="pause" size={14} color="#FFFFFF" stroke={3} />
          </Box>
        ) : (
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              ...(isSoon ? { borderWidth: 2, borderColor: c.ring } : { backgroundColor: c.green }),
            }}
          />
        )}
        <T w={600} lines={1} maxFontSizeMultiplier={1.4} style={{ maxWidth: most }}>
          {w.shortShop(work.name)}
        </T>
        <Icon name="down" size={16} stroke={2.4} />
      </Bar>
    </Press>
  );
}

/** What floats: glass on an iPad. On Android it lies plain on the page. */
function Bar({ children, style }: { readonly children: React.ReactNode; readonly style?: object }) {
  const inside = { flexDirection: "row", alignItems: "center", borderRadius: 25, ...style } as const;
  return isIphone ? (
    <Glass firm style={inside}>
      {children}
    </Glass>
  ) : (
    <View style={inside}>{children}</View>
  );
}

export function MyPicture({ name, size = 46 }: { readonly name: string; readonly size?: number }) {
  const { c } = useLook();
  return (
    <Box
      w={size}
      h={size}
      round={size / 2}
      bg={c.ink}
      at="center"
      spread="center"
      // A tablet may have a dark card behind it.
      style={{ boxShadow: `0px 0px 0px 2px ${c.page}` }}
    >
      <T
        w={600}
        color={c.page}
        style={{ fontSize: size * 0.4, lineHeight: size * 0.5 }}
        maxFontSizeMultiplier={1}
      >
        {(w.firstName(name)[0] ?? "?").toUpperCase()}
      </T>
    </Box>
  );
}

/** At the right of the bar of a phone: what happened, and whose phone it is. */
export function PhoneSigns() {
  const { work } = useShop();
  const tablet = useTablet();
  const { news } = useMarks();
  // "It is me" on a phone of the shop: how long she may still see the numbers, and the way to end it.
  if (tablet?.acts) return <ThisTablet.Acting {...tablet.acts} />;
  // A tablet in a narrow window looks like a phone, and is none.
  const kind = tablet?.kind === "phone" ? "phone" : "tablet";
  return (
    <>
      <Press to={paths.notices} label={news ? "What happened. Something is new" : "What happened"} round={24}>
        <Bar style={{ width: byOs(46, 48), height: byOs(46, 48), justifyContent: "center" }}>
          <Bell isNew={news} />
        </Bar>
      </Press>
      <Press
        to={tablet ? paths.thisTablet : paths.me}
        label={tablet ? `This ${kind} of the shop` : "You"}
        round={24}
      >
        {tablet ? (
          <Bar style={{ width: 46, height: 46, justifyContent: "center" }}>
            <Icon name={kind} size={22} stroke={2} />
          </Bar>
        ) : (
          <View style={{ paddingRight: byOs(0, 10) }}>
            <MyPicture name={work.me.name} />
          </View>
        )}
      </Press>
    </>
  );
}

function Bell({ isNew }: { readonly isNew: boolean }) {
  const { c } = useLook();
  return (
    <>
      <Icon name="bell" size={22} stroke={2} />
      {isNew ? (
        <View
          style={{
            position: "absolute",
            top: 10,
            right: 11,
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: c.blue,
            borderWidth: 1.5,
            borderColor: c.page,
          }}
        />
      ) : null}
    </>
  );
}

/** The bars around the tabs, for each kind of screen. */
export function Bars() {
  return useShape() === "phone" ? <PhoneBar /> : <TabletBars />;
}

/** At the end of a page that has the button of the camera in its corner, so that nothing has to stay below it. */
export function BelowTheScan() {
  return useScans() ? <View style={{ height: 60 }} /> : null;
}
/** Somebody may stand here with a code on their phone. */
function useScans(): boolean {
  const { worksThere } = useShop();
  const { pickup } = useOffers();
  return worksThere && pickup;
}

function PhoneBar() {
  const { c } = useLook();
  const insets = useSafeAreaInsets();
  const tabs = useTabs();
  const mayScan = useScans();
  const path = usePathname();
  // On the list of boxes there is a button at this place, and on the roast nobody looks for a code.
  const shown = useShown();
  const scans = mayScan && (path === "/" || (path === "/orders" && shown !== "ship"));
  const bar = (
    <Box row role="tablist" at="stretch" {...(isIphone ? { flex: true } : { px: 4, pt: 8 })}>
      {tabs.map((t) => (
        <Press
          key={t.name}
          role="tab"
          testID={`tab-${t.name}`}
          on={t.on}
          onPress={t.go}
          round={27}
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            gap: isIphone ? 1 : 4,
            ...(isIphone
              ? { height: 54, backgroundColor: t.on ? c.fill : "transparent" }
              : { minHeight: 56 }),
          }}
        >
          <Box
            w={58}
            h={isIphone ? 26 : 32}
            round={16}
            at="center"
            spread="center"
            bg={!isIphone && t.on ? c.paleBlue : "transparent"}
          >
            <Icon
              name={t.icon}
              size={24}
              color={t.on ? c.tab : isIphone ? c.ink : c.soft}
              stroke={t.on ? 2.2 : 1.8}
            />
          </Box>
          <T k="tabLabel" color={t.on ? (isIphone ? c.tab : c.ink) : isIphone ? c.ink : c.soft}>
            {t.title}
          </T>
          {/* After its name, so that a screen reader says them in this order. */}
          <Mark
            n={t.mark}
            style={{ position: "absolute", top: isIphone ? 4 : 0, left: "50%", marginLeft: 4 }}
          />
        </Press>
      ))}
    </Box>
  );
  return (
    <>
      {scans ? (
        <Press
          to={paths.scan}
          label="Scan a code"
          feel="card"
          round={isIphone ? 33 : 18}
          style={{
            position: "absolute",
            right: 16,
            bottom: insets.bottom + (isIphone ? 74 : 84),
            height: isIphone ? 66 : 60,
            ...(isIphone ? { width: 66 } : { paddingHorizontal: 18 }),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            backgroundColor: c.blue,
            boxShadow: "0px 8px 22px rgba(20,50,90,0.32)",
          }}
        >
          <Icon name="scan" size={isIphone ? 30 : 26} color={c.onBlue} stroke={2.1} />
          {isIphone ? null : (
            <T w={500} color={c.onBlue} maxFontSizeMultiplier={1.4}>
              Scan
            </T>
          )}
        </Press>
      ) : null}
      {isIphone ? (
        <Box
          px={14}
          pointerEvents="box-none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            paddingBottom: Math.max(insets.bottom - 12, 12),
            backgroundImage: `linear-gradient(to top, ${c.page} 20%, ${transparent(c.page)})`,
          }}
        >
          <Glass style={{ height: 62, borderRadius: 31, padding: 4, flexDirection: "row" }}>{bar}</Glass>
        </Box>
      ) : (
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: c.tabs,
            paddingBottom: insets.bottom,
          }}
        >
          {bar}
        </View>
      )}
    </>
  );
}

type Opened = "notices" | "tablet" | null;

function TabletBars() {
  const { c, width } = useLook();
  const insets = useSafeAreaInsets();
  const tabs = useTabs();
  const { work } = useShop();
  const mayScan = useScans();
  const tablet = useTablet();
  const { news } = useMarks();
  const [open, setOpen] = useState<Opened>(null);
  const acts = tablet?.acts ?? null;
  const isNarrow = width < 1000;
  // Whoever looks at the numbers for ten minutes has one tab more, and a clock at the right.
  const isTight = isNarrow || (acts !== null && width < 1120);
  const isSmall = isNarrow || acts !== null;
  const top = insets.top + 8;
  const scan = !mayScan ? null : isIphone ? (
    isNarrow && acts ? null : (
      <Press to={paths.scan} label="Scan a code" feel="card" round={24}>
        <Box
          row
          gap={8}
          h={48}
          px={isSmall ? 0 : 18}
          round={24}
          bg={c.blue}
          at="center"
          spread="center"
          style={{ minWidth: 48 }}
        >
          <Icon name="scan" size={21} color={c.onBlue} stroke={2.2} />
          {isSmall ? null : (
            <T w={600} color={c.onBlue} maxFontSizeMultiplier={1.2}>
              Scan
            </T>
          )}
        </Box>
      </Press>
    )
  ) : (
    <Press to={paths.scan} label="Scan a code" feel="card" round={18}>
      <Box w={60} h={60} round={18} bg={c.blue} at="center" spread="center">
        <Icon name="scan" size={27} color={c.onBlue} stroke={2.1} />
      </Box>
    </Press>
  );
  const bell = (
    <Press
      onPress={() => setOpen("notices")}
      label={news ? "What happened. Something is new" : "What happened"}
      round={24}
    >
      <Bar style={{ width: 48, height: 48, justifyContent: "center" }}>
        <Bell isNew={news} />
      </Bar>
    </Press>
  );
  return (
    <>
      {isIphone ? null : <Rail tabs={tabs} scan={scan} bell={bell} />}
      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top,
          left: isIphone ? 20 : RAIL + 16,
          right: 20,
          height: TOP_BAR,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <ShopPill />
        <Box row gap={10}>
          {isIphone ? scan : null}
          {isIphone ? bell : null}
          {tablet && !acts ? (
            <Press
              onPress={() => setOpen("tablet")}
              label={`This tablet: ${placeWord(tablet.place)}`}
              round={24}
            >
              <Bar
                style={{
                  height: 48,
                  paddingHorizontal: isNarrow ? 13 : 16,
                  gap: 8,
                  ...(isIphone ? {} : { backgroundColor: c.card }),
                }}
              >
                <Icon name="tablet" size={21} stroke={2} />
                {isNarrow ? null : (
                  <T w={600} maxFontSizeMultiplier={1.2}>
                    {placeWord(tablet.place)}
                  </T>
                )}
              </Bar>
            </Press>
          ) : tablet && acts ? (
            <ThisTablet.Acting
              name={acts.name}
              until={acts.until}
              says={isNarrow ? "clock" : isTight ? "name and clock" : "all"}
            />
          ) : (
            <Press to={paths.me} label="You" round={24}>
              <MyPicture name={work.me.name} size={48} />
            </Press>
          )}
        </Box>
      </View>
      {isIphone ? (
        <View
          pointerEvents="box-none"
          style={{ position: "absolute", top, left: 0, right: 0, height: TOP_BAR, alignItems: "center" }}
        >
          <Glass
            firm
            style={{ height: TOP_BAR, borderRadius: 25, padding: 3, flexDirection: "row" }}
            role="tablist"
          >
            {tabs.map((t) => (
              <Press
                key={t.name}
                role="tab"
                testID={`tab-${t.name}`}
                on={t.on}
                onPress={t.go}
                round={22}
                style={{
                  height: 44,
                  paddingHorizontal: width < 800 ? 8 : isTight ? 12 : 18,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 7,
                  backgroundColor: t.on ? c.fill : "transparent",
                }}
              >
                <T w={600} color={t.on ? c.tab : c.ink} maxFontSizeMultiplier={isTight ? 1 : 1.2}>
                  {t.title}
                </T>
                <Mark n={t.mark} />
              </Press>
            ))}
          </Glass>
        </View>
      ) : null}
      {open ? (
        <Popover
          top={top + TOP_BAR + 8}
          fromRail={!isIphone && open === "notices"}
          onClose={() => setOpen(null)}
          label={open === "notices" ? "What happened" : "This tablet"}
        >
          {open === "notices" ? (
            <Notices onOpen={() => setOpen(null)} />
          ) : (
            <ThisTablet onOpen={() => setOpen(null)} />
          )}
        </Popover>
      ) : null}
    </>
  );
}

/** The tabs of an Android tablet, at the left. */
function Rail({
  tabs,
  scan,
  bell,
}: {
  readonly tabs: readonly (TabInfo & { on: boolean; mark: number; go: () => void })[];
  readonly scan: React.ReactNode;
  /** Far away from the tabs, at the end. */
  readonly bell: React.ReactNode;
}) {
  const { c } = useLook();
  const insets = useSafeAreaInsets();
  return (
    <Box
      at="center"
      gap={12}
      w={RAIL}
      bg={c.tabs}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        bottom: 0,
        paddingTop: insets.top + 14,
        paddingBottom: Math.max(insets.bottom, 18),
      }}
    >
      <Box pb={12}>{scan}</Box>
      <Box role="tablist" at="center" gap={12}>
        {tabs.map((t) => (
          <Press
            key={t.name}
            role="tab"
            testID={`tab-${t.name}`}
            on={t.on}
            onPress={t.go}
            style={{ alignItems: "center", gap: 4, minHeight: 60, width: RAIL }}
          >
            <Box w={58} h={34} round={17} at="center" spread="center" bg={t.on ? c.paleBlue : "transparent"}>
              <Icon name={t.icon} size={24} color={t.on ? c.onPaleBlue : c.soft} stroke={t.on ? 2.1 : 1.8} />
            </Box>
            <T k="tabLabel" w={t.on ? 600 : 500} color={t.on ? c.ink : c.soft}>
              {t.title}
            </T>
            <Mark n={t.mark} style={{ position: "absolute", top: -4, left: "50%", marginLeft: 5 }} />
          </Press>
        ))}
      </Box>
      <View style={{ flexGrow: 1 }} />
      {bell}
    </Box>
  );
}
