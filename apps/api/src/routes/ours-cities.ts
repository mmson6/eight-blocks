import type { App } from "@eightblocks/backend";
import {
  addCity,
  addMailHolidays,
  announceCity,
  announceTerms,
  changeCity,
  done,
  getCities,
  lookedUpTown,
  openCity,
  removeMailHoliday,
  setCityRule,
  takeTermsBack,
} from "@eightblocks/contracts";
import type { MailHoliday, PlainDate } from "@eightblocks/core";
import type { Open } from "../open";
import { oneOfUs } from "./ours-day";

/** Cities, the sales tax by town, the days without mail, and the letters about our terms (Web 10.16, 10.13). */
export function oursCityRoutes(open: Open, app: App) {
  const { ourCities: cities, ourTerms: terms } = app;

  open(getCities, () => app.pages.oursCities.cities());
  open(addCity, (call) => cities.add(oneOfUs(call), call.body));
  open(changeCity, async (call) => {
    await cities.change(oneOfUs(call), call.params.slug, call.body);
    return done;
  });
  open(setCityRule, async (call) => {
    await cities.setRule(oneOfUs(call), call.params.slug, call.params.rule, call.body.value);
    return done;
  });
  open(announceCity, async (call) => {
    await cities.announce(oneOfUs(call), call.params.slug, call.body.on);
    return done;
  });
  open(openCity, (call) => cities.open(oneOfUs(call), call.params.slug));

  open(lookedUpTown, (call) =>
    cities.lookedUp(oneOfUs(call), { ...call.body, from: call.body.from as PlainDate }),
  );
  open(addMailHolidays, async (call) => {
    await cities.addHolidays(oneOfUs(call), call.body.days as MailHoliday[]);
    return done;
  });
  open(removeMailHoliday, async (call) => {
    await cities.removeHoliday(oneOfUs(call), call.params.on as PlainDate);
    return done;
  });

  open(announceTerms, (call) =>
    terms.announce(oneOfUs(call), { ...call.body, startsOn: call.body.startsOn as PlainDate }),
  );
  open(takeTermsBack, (call) => terms.takeBack(oneOfUs(call), call.body.because));
}
