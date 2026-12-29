import { listNotices } from "@eightblocks/contracts";
import { renew } from "@eightblocks/phone/api/query";
import { useGo } from "@eightblocks/phone/kit/go";
import { say } from "@eightblocks/phone/kit/say";
import { useMe } from "@eightblocks/phone/me/me";
import {
  prepareNotices,
  remind,
  type Tapped,
  useArrivals,
  useTaps,
} from "@eightblocks/phone/platform/notices";
import { now, zoneHere } from "@eightblocks/phone/platform/now";
import { openOnTheWebsite } from "@eightblocks/phone/platform/web-page";
import * as w from "@eightblocks/words";
import { useCallback, useEffect } from "react";
import { renewOrders } from "../orders/use-order";
import { useOutsideIsRight } from "../out/keep";
import { useIconMenu } from "../out/use-icon-menu";
import { renewShelf } from "../shelf/use-shelf";
import { useLockScreenIsRight } from "./lock-screen";
import { afterTap, NOTICE_BUTTONS, NOTICE_TOPICS, remindWhen } from "./notice-buttons";
import { registerPhone } from "./this-phone";
import { useGoesWithThem } from "./whose";

/** What a notice is about has changed, so nothing on the phone is new any more. */
const renewAll = () => void Promise.all([renewOrders(), renewShelf(), renew(listNotices)]);

/** Stands once in the app: it tells our server where this phone is, and opens what somebody pressed. */
export function NoticesHost() {
  const go = useGo();
  const me = useMe();
  const id = me?.email;
  useGoesWithThem();
  useLockScreenIsRight();
  useOutsideIsRight();
  useIconMenu();
  useEffect(() => {
    prepareNotices({ buttons: NOTICE_BUTTONS, topics: NOTICE_TOPICS }).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (id) registerPhone("quietly").catch(() => undefined);
  }, [id]);

  const tapped = useCallback(
    (t: Tapped) => {
      renewAll();
      const then = afterTap(t);
      if (!then) return;
      if ("open" in then) return go(then.open);
      if ("web" in then) return openOnTheWebsite(then.web);
      const at = remindWhen(then.remind, now());
      const { opens, kind, title, body } = t;
      const isToday = at.getDate() === now().getDate();
      void remind({ id: `again:${opens}`, title, body, at, opens, kind }).then(() =>
        say(`We remind you ${isToday ? `at ${w.time(at, zoneHere())}` : "tomorrow"}`),
      );
    },
    [go],
  );
  useTaps(tapped);
  useArrivals(renewAll);
  return null;
}
