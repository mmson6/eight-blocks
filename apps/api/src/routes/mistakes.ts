import { type App, deviceName } from "@eightblocks/backend";
import { done, fixMistake, listMistakes, tellMistake } from "@eightblocks/contracts";
import { localTime, OUR_TIME_ZONE } from "@eightblocks/core";
import type { Open } from "../open";
import { iso, isoOrNull } from "../views";

/** What our own programs could not do: told by the website and by browsers, read by us (Web 10.30). */
export function mistakeRoutes(open: Open, app: App) {
  open(tellMistake, async ({ body, request }) => {
    const isOurs = body.side === "website";
    await app.ourMistakes.heard({
      ...body,
      // The website sends along the word of the page that broke. A browser and an app have none: this call is only the message about it.
      trace: isOurs ? request.id : null,
      device: isOurs ? null : deviceName(request.headers["user-agent"] ?? ""),
    });
    return done;
  });
  open(listMistakes, async () => ({
    today: localTime(app.clock.now(), OUR_TIME_ZONE).day,
    timeZone: OUR_TIME_ZONE,
    mistakes: (await app.ourMistakes.list()).map((m) => ({
      ...m,
      firstAt: iso(m.firstAt),
      lastAt: iso(m.lastAt),
      fixedAt: isoOrNull(m.fixedAt),
    })),
  }));
  open(fixMistake, async ({ params }) => {
    await app.ourMistakes.fix(params.id);
    return done;
  });
}
