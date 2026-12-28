import { listNotices } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { useCallback, useEffect } from "react";
import { renew } from "../api/query";
import { say } from "../kit/say";
import { renewOrders } from "../orders/use-order";
import { prepareNotices, remind, type Tapped, useArrivals, useTaps } from "../platform/notices";
import { now, zoneHere } from "../platform/now";
import { openOnTheWebsite } from "../platform/web-page";
import { renewShelf } from "../shelf/use-shelf";
import { afterTap, NOTICE_BUTTONS, NOTICE_TOPICS, remindWhen } from "./notice-buttons";
import { registerPhone } from "./phone";
import { useMe } from "./visitor";

/** What a notice is about has changed, so nothing on the phone is new any more. */
const renewAll = () => void Promise.all([renewOrders(), renewShelf(), renew(listNotices)]);

/** Stands once in the app: it tells our server where this phone is, and opens what somebody pressed. */
export function NoticesHost() {
  const router = useRouter();
  const me = useMe();
  const id = me?.email;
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
      if ("open" in then) return router.push(then.open);
      if ("web" in then) return openOnTheWebsite(then.web);
      const at = remindWhen(then.remind, now());
      const { opens, kind, title, body } = t;
      void remind({ id: `again:${opens}`, title, body, at, opens, kind }).then(() =>
        say(`We remind you ${then.remind === "tomorrow" ? "tomorrow" : `at ${w.time(at, zoneHere())}`}`),
      );
    },
    [router],
  );
  useTaps(tapped);
  useArrivals(renewAll);
  return null;
}
