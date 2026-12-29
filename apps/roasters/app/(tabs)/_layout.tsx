import { TabList, TabSlot, Tabs, TabTrigger } from "expo-router/ui";
import { Bars } from "../../src/kit/bars";
import { AtWork } from "../../src/kit/route";
import { addressOf, TABS } from "../../src/kit/tabs";

/** The tabs are our own on every device: they depend on who works, and on a tablet they float over the color of a coffee. */
export default function TabsOfTheShop() {
  return (
    <AtWork>
      <Tabs style={{ flex: 1 }}>
        <TabSlot style={{ flex: 1 }} />
        <TabList style={{ display: "none" }}>
          {TABS.map(({ name }) => (
            <TabTrigger key={name} name={name} href={addressOf(name) as "/"} />
          ))}
        </TabList>
        <Bars />
      </Tabs>
    </AtWork>
  );
}
