import { Box } from "@eightblocks/phone/kit/box";
import { Icon } from "@eightblocks/phone/kit/icon";
import { transparent } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { isIphone } from "@eightblocks/phone/look/os";
import { Glass } from "@eightblocks/phone/platform/glass";
import { usePathname, useRouter } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLive } from "../me/live";
import { LiveOrder } from "../me/live-order";
import { TABS } from "./tab-bar";

/** The tabs as the drawings show them, for the version in a browser. */
export function DrawnTabs() {
  const { c } = useLook();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const path = usePathname();
  const live = useLive();
  const isOn = (name: string) => path === (name === "index" ? "/" : `/${name}`);
  const go = (name: string) => () => router.navigate((name === "index" ? "/" : `/${name}`) as "/");
  if (!isIphone)
    return (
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
        {live ? (
          <Box px={12} pb={10} style={{ marginTop: -34 }}>
            <LiveOrder live={live} />
          </Box>
        ) : null}
        <Box row px={8} pt={live ? 0 : 10} at="stretch" role="tablist">
          {TABS.filter((t) => t.name !== "search").map(({ name, title, icon }) => {
            const on = isOn(name);
            return (
              <Press
                key={name}
                role="tab"
                on={on}
                onPress={go(name)}
                style={{ flex: 1, alignItems: "center", gap: 4, minHeight: 56 }}
              >
                <Box
                  w={58}
                  h={32}
                  round={16}
                  at="center"
                  spread="center"
                  bg={on ? c.paleBlue : "transparent"}
                >
                  <Icon name={icon} size={24} color={on ? c.onPaleBlue : c.soft} stroke={on ? 2.1 : 1.8} />
                </Box>
                <T k="tabLabel" w={on ? 600 : 500} color={on ? c.ink : c.soft}>
                  {title}
                </T>
              </Press>
            );
          })}
        </Box>
      </View>
    );
  return (
    <Box
      gap={8}
      px={20}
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
      {live ? <LiveOrder live={live} /> : null}
      <Box row gap={8} role="tablist">
        <Glass style={{ flex: 1, height: 62, borderRadius: 31, padding: 4, flexDirection: "row" }}>
          {TABS.filter((t) => t.name !== "search").map(({ name, title, icon }) => {
            const on = isOn(name);
            return (
              <Press
                key={name}
                role="tab"
                on={on}
                onPress={go(name)}
                round={27}
                style={{
                  flex: 1,
                  height: 54,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 1,
                  backgroundColor: on ? c.fill : "transparent",
                }}
              >
                <Icon name={icon} size={25} color={on ? c.tab : c.ink} stroke={on ? 2.2 : 1.8} />
                <T k="tabLabel" color={on ? c.tab : c.ink}>
                  {title}
                </T>
              </Press>
            );
          })}
        </Glass>
        <Press role="tab" on={isOn("search")} onPress={go("search")} label="Search">
          <Glass
            style={{
              width: 62,
              height: 62,
              borderRadius: 31,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="search" size={25} color={isOn("search") ? c.tab : c.ink} stroke={2} />
          </Glass>
        </Press>
      </Box>
    </Box>
  );
}
