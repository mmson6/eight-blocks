import { OpensItself } from "@eightblocks/phone/kit/go";
import { Waiting } from "@eightblocks/phone/kit/loaded";
import { useLook } from "@eightblocks/phone/look/look";
import {
  type Href,
  Redirect,
  useFocusEffect,
  useLocalSearchParams,
  usePathname,
  useRouter,
} from "expo-router";
import { type ReactNode, useCallback } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { paths } from "../paths";
import { ShopIsHere, useWhether } from "../shop/shop";
import { useWasAt } from "../shop/was-at";
import { type PagePattern, PLACES } from "../where";
import { putInTab, useOpensBeside } from "./beside";
import { pageFor } from "./registry";
import { useShape } from "./shape";
import { addressOf } from "./tabs";

/** Stands around every page of a shop: whoever is not signed in begins at the first page, and whoever has several shops says which one. */
export function AtWork({ children }: { readonly children: ReactNode }) {
  const { is, me, shop } = useWhether();
  const beside = useOpensBeside(false);
  const was = useWasAt();
  // They worked for this shop here until a moment ago.
  if (was && is !== "asking" && !me?.shops.some((s) => s.slug === was.slug))
    return <Redirect href={paths.gone} />;
  if (is === "out") return <Redirect href={paths.start} />;
  if (is === "none") return <Redirect href={paths.none} />;
  if (is === "which") return <Redirect href={paths.which} />;
  if (!shop) return <OneMoment />;
  return (
    <ShopIsHere shop={shop} waits={<OneMoment />}>
      <OpensItself value={beside}>{children}</OpensItself>
    </ShopIsHere>
  );
}

function OneMoment() {
  const { c } = useLook();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: c.page, paddingTop: insets.top + 80, paddingHorizontal: 20 }}>
      <Waiting />
    </View>
  );
}

/**
 * What the file of a page in app/ shows. On a phone the page itself. On a tablet it stands in its tab, so whoever comes straight to it is led
 * there.
 */
export function PageRoute({ is }: { readonly is: PagePattern }) {
  const params = useLocalSearchParams<Record<string, string>>();
  const shape = useShape();
  const path = usePathname();
  const { tab } = PLACES[is];
  if (shape !== "phone") {
    const inPath = [...is.matchAll(/\[(\w+)\]/g)].map((m) => m[1]);
    const rest = Object.entries(params).filter(([name]) => !inPath.includes(name));
    return (
      <LedTo tab={addressOf(tab)} open={rest.length > 0 ? `${path}?${new URLSearchParams(rest)}` : path} />
    );
  }
  const Of = pageFor(is);
  return (
    <AtWork>
      <Of {...params} />
    </AtWork>
  );
}

function LedTo({ tab, open }: { readonly tab: string; readonly open: string }) {
  const router = useRouter();
  useFocusEffect(
    useCallback(() => {
      putInTab(open);
      // The window grew while the page lay over its tab: the tab is still there, and a second one on top would do everything twice.
      if (router.canDismiss()) {
        router.dismissAll();
        router.navigate(tab as Href);
      } else router.replace(tab as Href);
    }, [router, tab, open]),
  );
  return null;
}
