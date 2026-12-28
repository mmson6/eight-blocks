import { NativeTabs } from "expo-router/native-tabs";
import { TABS } from "../../src/kit/tab-bar";
import { useLook } from "../../src/look/look";
import { isIphone } from "../../src/look/os";
import { useLive } from "../../src/me/live";
import { LiveOrder } from "../../src/me/live-order";

const SIGNS = {
  index: require("../../assets/tabs/today.png"),
  shop: require("../../assets/tabs/shop.png"),
  orders: require("../../assets/tabs/orders.png"),
  shelf: require("../../assets/tabs/shelf.png"),
  search: require("../../assets/tabs/search.png"),
} as const;

export const unstable_settings = { initialRouteName: "index" };

/** The tabs of the phone itself: glass from iOS 26 on, the bar of Material on Android, a column at the side of a tablet. */
export default function Tabs() {
  const { c } = useLook();
  const live = useLive();
  return (
    <NativeTabs
      tintColor={c.tab}
      minimizeBehavior="onScrollDown"
      sidebarAdaptable
      {...(isIphone
        ? {}
        : {
            backgroundColor: c.tabs,
            indicatorColor: c.paleBlue,
            iconColor: { default: c.soft, selected: c.tab },
            labelStyle: { default: { color: c.soft }, selected: { color: c.ink } },
            labelVisibilityMode: "labeled" as const,
          })}
    >
      {TABS.filter((t) => isIphone || t.name !== "search").map(({ name, title }) => (
        <NativeTabs.Trigger
          key={name}
          name={name}
          {...(name === "search" ? { role: "search" as const } : {})}
        >
          <NativeTabs.Trigger.Icon src={SIGNS[name]} renderingMode="template" />
          <NativeTabs.Trigger.Label>{title}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
      {live && isIphone ? (
        <NativeTabs.BottomAccessory>
          <LiveOrder live={live} plain />
        </NativeTabs.BottomAccessory>
      ) : null}
    </NativeTabs>
  );
}
