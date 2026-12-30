import { useGo } from "@eightblocks/phone/kit/go";
import { byOs } from "@eightblocks/phone/look/os";
import * as QuickActions from "expo-quick-actions";
import { useEffect } from "react";
import { fromOutside } from "../from-outside";
import { opens } from "./opens";

/** What comes up when somebody keeps a finger on our icon (roasters 9.6). `isIn`: somebody works here. `seesMoney`: their costs, too. */
export const iconMenu = (o: { readonly isIn: boolean; readonly seesMoney: boolean }): Promise<unknown> =>
  QuickActions.setItems(
    !o.isIn
      ? []
      : [
          line("scan", "Scan a code", "qrcode.viewfinder"),
          line("roast", "Today’s roast", "flame"),
          line("sold_out", "Sold out", "tag"),
          ...(o.seesMoney ? [line("receipt", "Photo of a receipt", "camera")] : []),
        ],
  );
const PAGES = { scan: "/scan", roast: "/roast", sold_out: "/sold-out", receipt: "/receipt" } as const;
const line = (id: keyof typeof PAGES, title: string, symbol: string): QuickActions.Action => ({
  id,
  title,
  icon: byOs(`symbol:${symbol}`, `menu_${id}`),
  params: { page: opens(PAGES[id]) },
});

/** Somebody pressed a line of it. It may have started the app. Stands once in the app. */
export function useIconMenu(): void {
  const go = useGo();
  useEffect(() => {
    const open = (action: QuickActions.Action) => {
      const page = action.params?.page;
      const to = typeof page === "string" ? fromOutside(page) : null;
      if (to && "open" in to) go(to.open);
    };
    if (QuickActions.initial) open(QuickActions.initial);
    const pressed = QuickActions.addListener(open);
    return () => pressed.remove();
  }, [go]);
}
