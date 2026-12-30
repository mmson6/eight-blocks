import type { DevicePlace } from "@eightblocks/contracts";
import type { Shown } from "../orders/shown";
import { paths } from "../paths";
import type { Stage } from "../today/matters";

/** What this place needs now. `boxes`: so many of today have no label yet. */
export function homeOf(o: {
  readonly place: DevicePlace | null;
  readonly stage: Stage | null;
  readonly boxes: number;
}): { readonly to: string; readonly list?: Shown } {
  const { stage } = o;
  switch (o.place) {
    case "counter":
      if (stage?.is === "shelf") return { to: String(paths.shelfReady) };
      // Is it there, or when does it come? Both buttons are on the first page.
      if (stage?.is === "late_ready") return { to: String(paths.today) };
      if (stage?.is === "count") return { to: String(paths.closing) };
      return { to: String(paths.orders), list: "shelf" };
    case "roaster":
      return { to: String(stage?.is === "late_roast" ? paths.today : paths.roast) };
    case "packing":
      if (stage?.is === "pack") return { to: String(paths.pack(stage.on)) };
      if (o.boxes > 0) return { to: String(paths.orders), list: "ship" };
      return { to: String(paths.roast) };
    default:
      // A tablet for everything stays with the roast until the last batch has its tick.
      return { to: String(stage?.is === "roast" && stage.isBegun ? paths.roast : paths.today) };
  }
}
