import { TabList, TabSlot, Tabs, TabTrigger } from "expo-router/ui";
import { DrawnTabs } from "../../src/kit/drawn-tabs";
import { TABS } from "../../src/kit/tab-bar";

/** A browser has no tabs of a phone, so this draws them. */
export default function TabsInBrowser() {
  return (
    <Tabs style={{ flex: 1 }}>
      <TabSlot style={{ flex: 1 }} />
      <TabList style={{ display: "none" }}>
        {TABS.map(({ name }) => (
          <TabTrigger key={name} name={name} href={name === "index" ? "/" : `/${name}`} />
        ))}
      </TabList>
      <DrawnTabs />
    </Tabs>
  );
}
