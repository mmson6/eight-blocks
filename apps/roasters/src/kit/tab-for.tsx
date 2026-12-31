import { Broken } from "@eightblocks/phone/screens/broken";
import { type Href, Redirect } from "expo-router";
import type { ComponentType } from "react";
import { useShop } from "../shop/shop";
import { addressOf, type TabInfo, tabsOf } from "./tabs";

/**
 * A tab, for whoever has it. An old link can lead anybody there, the ten minutes of "It is me" are over, or somebody works as staff from now on:
 * then they come to the first tab that they have.
 */
export const tabFor = (name: TabInfo["name"], Of: ComponentType) =>
  function OneTab() {
    const theirs = tabsOf(useShop().role);
    if (theirs.some((t) => t.name === name))
      return (
        <Broken>
          <Of />
        </Broken>
      );
    return <Redirect href={addressOf(theirs[0]?.name ?? "index") as Href} />;
  };
