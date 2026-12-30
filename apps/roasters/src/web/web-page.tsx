import { makeWebLink, sendToMe } from "@eightblocks/contracts";
import { ApiError, ask } from "@eightblocks/phone/api/ask";
import { webPage } from "@eightblocks/phone/api/site";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { TroubleCard, Waiting } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { useBackButton } from "@eightblocks/phone/platform/back-button";
import { useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Tile } from "../kit/parts";
import { paths } from "../paths";
import { beat } from "../shop/pulse";
import { renewAll } from "../shop/renew";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { shopPath } from "./files";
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
  /** On a device of the shop: what does not open here. */
  const [notHere, setNotHere] = useState<NotHere | null>(null);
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
  useEffect(() => () => void renewAll(), []);

  const canGoBack = now?.canGoBack ?? false;
  useBackButton(
    () => {
      if (notHere) setNotHere(null);
      else page.current?.back();
      return true;
    },
    canGoBack || notHere !== null,
  );

  /** Where she is on our website, as the address of a page of this shop. */
  const pathNow = shopPath(now?.url ?? "", shop) ?? to ?? "/";
  const isHers = isShops && acts !== null;
  const outside = useCallback(
    (address: string) => {
      // A sign-in at a bank or at Square would stay in the browser of this tablet, and the next person could use it (rule 92).
      if (isHers && /^https?:/.test(address))
        setNotHere({ what: "page", host: new URL(address).host, to: pathNow });
      else void Linking.openURL(address).catch(() => undefined);
    },
    [isHers, pathNow],
  );
  /** The browser of the phone does not know who they are. So it gets a link of its own, to exactly this page. */
  const signedIn = useCallback(
    async (address: string) => {
      const { pathname, search } = new URL(address);
      const mine = shopPath(address, shop);
      if (mine === null && (isShops || !OF_A_PERSON.test(pathname))) return outside(address);
      const body = mine === null ? { to: `${pathname}${search}`, ours: true } : { to: mine };
      const a = await ask(makeWebLink, { params: { shop }, body }).catch(() => null);
      outside(a?.url ?? address);
    },
    [shop, isShops, outside],
  );
  const onFile = (address: string) => {
    const file = shopPath(address, shop);
    // The folder for the accountant does not stay on a tablet that everybody uses.
    if (isHers && file) setNotHere({ what: "file", host: null, to: file });
    else void signedIn(address);
  };
  const again = () => {
    setTrouble(null);
    setUrl(isOpen ? webPage(ours) : null);
    setN(n + 1);
  };
  const host = new URL(webPage("/")).host;
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <StatusBar style={dark ? "light" : "dark"} />
      {/* A screen reader finds nothing under the question. */}
      <View style={{ flex: 1 }} aria-hidden={notHere !== null}>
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
          {isHers ? null : (
            <Press
              label="Open it in the browser"
              onPress={() => void signedIn(now?.url ?? url ?? webPage("/"))}
              style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="out" size={21} color={c.link} stroke={2.2} />
            </Press>
          )}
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
              onFile={onFile}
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
      {notHere ? <OnHerPhone what={notHere} onBack={() => setNotHere(null)} /> : null}
    </View>
  );
}

interface NotHere {
  readonly what: "page" | "file";
  /** Whose sign-in it is. */
  readonly host: string | null;
  readonly to: string;
}
/** It goes to her own phone and her email instead, and this page stays where it was. */
function OnHerPhone({ what, onBack }: { readonly what: NotHere; readonly onBack: () => void }) {
  const { c } = useLook();
  const { shop } = useShop();
  const insets = useSafeAreaInsets();
  const { busy, wrong, run } = usePress();
  const [isSent, setIsSent] = useState(false);
  const here = byOs("iPad", "tablet");
  const send = () =>
    run(async () => {
      await ask(sendToMe, { params: { shop }, body: { to: what.to, what: what.what } });
      setIsSent(true);
    });
  return (
    <View
      accessibilityViewIsModal
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: c.page,
        paddingTop: insets.top + 56,
        paddingBottom: insets.bottom + 24,
        paddingHorizontal: 24,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Box gap={16} style={{ width: "100%", maxWidth: 460 }}>
        <Tile icon={isSent ? "check" : "phone"} shade={isSent ? "green" : "blue"} size={72} />
        <T k="h1">
          {isSent
            ? "It is on its way to you."
            : what.what === "file"
              ? "This file goes to your email."
              : "This one belongs on your own phone."}
        </T>
        <T k="body" tone="soft">
          {isSent
            ? "It stands in your email, and on your phone if our app is on it."
            : what.what === "file"
              ? `It has amounts in it, and everybody in the shop uses this ${here}.`
              : `${what.host ?? "The next page"} wants you to sign in. On this ${here} the next person could go on with that sign-in.`}
        </T>
        <Wrong>{wrong}</Wrong>
        {isSent ? null : (
          <Button large busy={busy} onPress={() => void send()}>
            Send it to me
          </Button>
        )}
        <Button kind="soft" large onPress={onBack}>
          {isSent ? "Done" : "Back to the page"}
        </Button>
      </Box>
    </View>
  );
}
