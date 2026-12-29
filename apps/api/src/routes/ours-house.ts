import type { App } from "@eightblocks/backend";
import {
  addStaff,
  changeStaff,
  done,
  flipSwitch,
  forgetStaffKey,
  getOurLog,
  getOurStaff,
  getSwitches,
  removeStaff,
  setBanner,
  setOldestApp,
} from "@eightblocks/contracts";
import type { Open } from "../open";
import { iso, isoOrNull } from "../views";
import { oneOfUs } from "./ours-day";

/** Our own people, the log, and the switches for a bad day (Web 10.17, 10.22). */
export function oursHouseRoutes(open: Open, app: App) {
  const pages = app.pages.oursHouse;

  // ---- 10.17 ----
  open(getOurStaff, async (call) => ({
    me: oneOfUs(call).email,
    staff: (await pages.staff()).map((p) => ({ ...p, passkeySince: isoOrNull(p.passkeySince) })),
  }));
  open(addStaff, async (call) => {
    await app.ourStaff.add(oneOfUs(call), call.body);
    return done;
  });
  open(changeStaff, async (call) => {
    await app.ourStaff.change(oneOfUs(call), call.params.email.toLowerCase(), call.body);
    return done;
  });
  open(removeStaff, async (call) => {
    await app.ourStaff.remove(oneOfUs(call), call.params.email.toLowerCase());
    return done;
  });
  open(forgetStaffKey, async (call) => {
    await app.ourStaff.forgetPasskeys(oneOfUs(call), call.params.email.toLowerCase());
    return done;
  });
  open(getOurLog, async ({ query }) => {
    const { lines, ...page } = await pages.log(query);
    return { ...page, lines: lines.map((l) => ({ ...l, at: iso(l.at) })) };
  });

  // ---- 10.22 ----
  open(getSwitches, async () => {
    const { switches, ...page } = await pages.switches();
    return {
      ...page,
      switches: switches.map((s) => ({ ...s, off: s.off && { ...s.off, at: isoOrNull(s.off.at) } })),
    };
  });
  open(flipSwitch, async (call) => {
    await app.ourSwitches.flip(oneOfUs(call), call.params.key, call.body);
    return done;
  });
  open(setBanner, async (call) => {
    await app.ourSwitches.say(oneOfUs(call), call.body.words);
    return done;
  });
  open(setOldestApp, async (call) => {
    await app.ourSwitches.oldestApp(oneOfUs(call), call.body.version, call.body.app);
    return done;
  });
}
