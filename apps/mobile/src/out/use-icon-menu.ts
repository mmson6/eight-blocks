import { useGo } from "@eightblocks/phone/kit/go";
import * as QuickActions from "expo-quick-actions";
import type { Href } from "expo-router";
import { useEffect } from "react";
import { fromOutside } from "../from-outside";

/** Somebody pressed a line of the menu behind our icon. It may have started the app. */
export function useIconMenu(): void {
  const go = useGo();
  useEffect(() => {
    const open = (action: QuickActions.Action) => {
      const page = action.params?.page;
      const to = typeof page === "string" ? fromOutside(page) : null;
      if (to && "open" in to) go(to.open as Href);
    };
    if (QuickActions.initial) open(QuickActions.initial);
    const pressed = QuickActions.addListener(open);
    return () => pressed.remove();
  }, [go]);
}
