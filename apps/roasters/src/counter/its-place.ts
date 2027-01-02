import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { closeEverything, useOpensBeside, useTopPage } from "../kit/beside";
import { useNow } from "../kit/clock";
import { show } from "../orders/shown";
import { paths } from "../paths";
import { useTablet } from "../shop/tablet";
import { useDay } from "../today/day";
import { beginAnew } from "./anew";
import { homeOf } from "./home-of";
import { untouchedFor } from "./touch";

// A tablet of the shop belongs to a place, and there it stands on the page that this place needs (rules 19 and 28). Somebody may open any other
// page of it. Ten minutes after the last touch it goes back by itself.

const TEN_MINUTES = 600_000;
/** On its own page, and nobody works there: then what is due may come at once. */
const A_MINUTE = 60_000;

/** Stands once in the app, on a tablet that belongs to the shop, as long as nobody has said "It is me". */
export function StandsAtItsPlace() {
  const place = useTablet()?.place ?? null;
  const { day, shown } = useDay();
  const router = useRouter();
  const opens = useOpensBeside(false);
  const path = usePathname();
  const here = useTopPage(path);
  /** Where it went by itself the last time. */
  const went = useRef<string | null>(null);
  const isFirst = useRef(true);
  const isAnew = useRef(false);
  const isKnown = day.data !== undefined;
  const { to, list } = homeOf({
    place,
    stage: shown?.stage ?? null,
    boxes: (day.data?.toShip ?? []).filter((b) => !b.label).length,
  });
  const usual = homeOf({ place, stage: null, boxes: 0 }).to;
  // Time goes by without anybody drawing this again.
  useNow(20_000);
  useEffect(() => {
    const rest = untouchedFor();
    const isLeft = rest >= TEN_MINUTES;
    if (isLeft && !isAnew.current) beginAnew(list);
    isAnew.current = isLeft;
    if (!isKnown || !place) return;
    const isItsOwn = here === usual || here === went.current;
    // Somebody has just switched it on, and has not gone anywhere yet.
    const isNew = isFirst.current && here === String(paths.today);
    isFirst.current = false;
    if (here === to || !(isNew || isLeft || (isItsOwn && rest >= A_MINUTE))) return;
    went.current = to;
    closeEverything();
    if (list) show(list);
    if (opens?.(to)) return;
    if (router.canDismiss()) router.dismissAll();
    router.navigate(to as "/");
  });
  return null;
}
