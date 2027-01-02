import { OpensItself } from "@eightblocks/phone/kit/go";
import { NeedsItOnce } from "@eightblocks/phone/kit/loaded";
import { useLook } from "@eightblocks/phone/look/look";
import { useWho } from "@eightblocks/phone/me/me";
import type { UseQueryResult } from "@tanstack/react-query";
import { Redirect, useFocusEffect, useLocalSearchParams, usePathname, useRouter } from "expo-router";
import { type ReactNode, useCallback } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { paths } from "../paths";
import { ShopIsHere, useWhether } from "../shop/shop";
import { useWasAt } from "../shop/was-at";
import type { PagePattern } from "../where";
import { leadIntoTab, useFirstTab, useOpensBeside } from "./beside";
import { pageFor } from "./registry";
import { useShape } from "./shape";

/** Stands around every page of a shop: whoever is not signed in begins at the first page, and whoever has several shops says which one. */
export function AtWork({ children }: { readonly children: ReactNode }) {
  const { is, me, shop } = useWhether();
  const who = useWho();
  const beside = useOpensBeside(false);
  const was = useWasAt();
  // They worked for this shop here until a moment ago.
  if (was && is !== "asking" && !me?.shops.some((s) => s.slug === was.slug))
    return <Redirect href={paths.gone} />;
  if (is === "out") return <Redirect href={paths.start} />;
  if (is === "none") return <Redirect href={paths.none} />;
  if (is === "which") return <Redirect href={paths.which} />;
  if (!shop) return <OneMoment of={who} />;
  return (
    <ShopIsHere shop={shop} waits={(asked) => <OneMoment of={asked} />}>
      <OpensItself value={beside}>{children}</OpensItself>
    </ShopIsHere>
  );
}

function OneMoment({ of }: { readonly of: UseQueryResult<unknown, Error> }) {
  const { c } = useLook();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: c.page, paddingTop: insets.top + 80, paddingHorizontal: 20 }}>
      <View style={{ width: "100%", maxWidth: 640, alignSelf: "center" }}>
        <NeedsItOnce of={of} />
      </View>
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
  if (shape !== "phone") {
    const inPath = [...is.matchAll(/\[(\w+)\]/g)].map((m) => m[1]);
    const rest = Object.entries(params).filter(([name]) => !inPath.includes(name));
    return (
      <AtWork>
        <LedInto open={rest.length > 0 ? `${path}?${new URLSearchParams(rest)}` : path} />
      </AtWork>
    );
  }
  const Of = pageFor(is);
  return (
    <AtWork>
      <Of {...params} />
    </AtWork>
  );
}

function LedInto({ open }: { readonly open: string }) {
  const router = useRouter();
  const first = useFirstTab();
  useFocusEffect(
    useCallback(() => {
      const tab = leadIntoTab(open, first);
      if (!tab) return;
      // The window grew while the page lay over its tab: the tab is still there, and a second one on top would do everything twice.
      if (router.canDismiss()) {
        router.dismissAll();
        router.navigate(tab);
      } else router.replace(tab);
    }, [router, open, first]),
  );
  return null;
}
