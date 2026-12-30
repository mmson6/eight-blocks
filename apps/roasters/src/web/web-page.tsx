import { makeWebLink } from "@eightblocks/contracts";
import { ApiError, ask } from "@eightblocks/phone/api/ask";
import { webPage } from "@eightblocks/phone/api/site";
import { Box } from "@eightblocks/phone/kit/box";
import { useBack } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { TroubleCard, Waiting } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { useBackButton } from "@eightblocks/phone/platform/back-button";
import { useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { paths } from "../paths";
import { beat } from "../shop/pulse";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { Inside } from "./inside";
import type { InsidePage } from "./inside.types";

/** Of a person, and not of a shop: their account, and our answers. Only these open signed in (apps/api/src/routes/hands.ts). */
const OF_A_PERSON = /^\/(account|help)(?=[/?]|$)/;

/**
 * A page of our website, in the app and signed in (8.9). What somebody does once a year stays there: taxes, imports, the agreement. `to`: a page
 * of this shop. `ours`: any other one. A tablet of the shop has no account, so there such a page opens as for everybody.
 */
export function WebPage() {
  const { to, ours } = useLocalSearchParams<{ to?: string; ours?: string }>();
  const { shop } = useShop();
  const isShops = useTablet() !== null;
  const { c, dark } = useLook();
  const insets = useSafeAreaInsets();
  const back = useBack(paths.shop);
  const page = useRef<InsidePage>(null);
  const isOpen = ours !== undefined && (isShops || !OF_A_PERSON.test(ours));
  const [url, setUrl] = useState<string | null>(isOpen ? webPage(ours) : null);
  const [now, setNow] = useState<{ readonly url: string; readonly canGoBack: boolean } | null>(null);
  const [trouble, setTrouble] = useState<"no_signal" | "down" | null>(null);
  const [n, setN] = useState(0);

  // The link works once and for one minute, so each opening has its own.
  useEffect(() => {
    if (isOpen || n < 0) return;
    let isOver = false;
    ask(makeWebLink, { params: { shop }, body: ours ? { to: ours, ours: true } : { to: to ?? "/" } })
      .then((a) => !isOver && setUrl(a.url))
      .catch((error: unknown) => {
        if (!isOver) setTrouble(error instanceof ApiError && error.status === 0 ? "no_signal" : "down");
      });
    return () => {
      isOver = true;
    };
  }, [ours, isOpen, to, shop, n]);

  // "It is me" is over: what stands on the screen was only for her, and our server has closed it.
  const acts = beat.useNow().pulse?.device?.acts?.name ?? null;
  const wasHers = useRef(acts !== null);
  useEffect(() => {
    if (acts !== null) wasHers.current = true;
    else if (wasHers.current) {
      wasHers.current = false;
      back();
    }
  }, [acts, back]);

  // Somebody may have changed anything there: a price, a day off, the bank.
  useEffect(() => () => void renewWork(), []);

  const canGoBack = now?.canGoBack ?? false;
  useBackButton(() => {
    page.current?.back();
    return true;
  }, canGoBack);

  const outside = useCallback((address: string) => void Linking.openURL(address).catch(() => undefined), []);
  /** The browser of the phone does not know who they are. So it gets a link of its own, to exactly this page. */
  const signedIn = useCallback(
    async (address: string) => {
      const { pathname, search } = new URL(address);
      const mine = pathname.replace(new RegExp(`^/roaster/${shop}(?=/|$)`), "");
      const isShopPage = mine !== pathname;
      if (!isShopPage && (isShops || !OF_A_PERSON.test(pathname))) return outside(address);
      const body = isShopPage
        ? { to: `${mine || "/"}${search}` }
        : { to: `${pathname}${search}`, ours: true };
      const a = await ask(makeWebLink, { params: { shop }, body }).catch(() => null);
      outside(a?.url ?? address);
    },
    [shop, isShops, outside],
  );
  const again = () => {
    setTrouble(null);
    setUrl(isOpen ? webPage(ours) : null);
    setN(n + 1);
  };
  const host = new URL(webPage("/")).host;
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <StatusBar style={dark ? "light" : "dark"} />
      <Box
        row
        gap={10}
        px={14}
        style={{ paddingTop: insets.top + 6, paddingBottom: 8, borderBottomWidth: 1, borderColor: c.line }}
      >
        <Press onPress={back} style={{ height: 44, justifyContent: "center", paddingHorizontal: 6 }}>
          <T k="row" w={600} color={c.link}>
            Done
          </T>
        </Press>
        <Box flex row spread="center" gap={7} h={38} round={19} bg={c.fill} px={14}>
          <Icon name="lock" size={14} color={c.soft} stroke={2.2} />
          <T k="small" tone="soft" lines={1}>
            {host}
          </T>
        </Box>
        <Press
          label="Open it in the browser"
          onPress={() => void signedIn(now?.url ?? url ?? webPage("/"))}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <Icon name="out" size={21} color={c.link} stroke={2.2} />
        </Press>
      </Box>
      {trouble ? (
        <Box p={20}>
          <TroubleCard trouble={trouble} again={again} />
        </Box>
      ) : url ? (
        <View style={{ flex: 1, paddingBottom: insets.bottom }}>
          <Inside
            key={url}
            url={url}
            page={page}
            onOther={outside}
            onFile={(file) => void signedIn(file)}
            onMove={setNow}
            onLost={() => setTrouble("down")}
            waits={
              <Box p={20}>
                <Waiting />
              </Box>
            }
          />
        </View>
      ) : (
        <Box p={20}>
          <Waiting />
        </Box>
      )}
    </View>
  );
}
