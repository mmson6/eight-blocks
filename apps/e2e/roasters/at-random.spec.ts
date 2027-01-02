import { pressAtRandom } from "../src/at-random";
import {
  AT,
  byAnother,
  COFFEE,
  makeAccountant,
  PEOPLE,
  shopTablet,
  sixOrders,
  test,
  workAs,
} from "../src/roasters";
import { TEAM } from "../src/shop";

// Somebody of the shop who presses whatever is there. E2E_RANDOM=300 is so many presses for each of them, E2E_SEED another way through the app. It is
// for whoever looks for mistakes, so no usual run has it.

const STEPS = Number(process.env.E2E_RANDOM ?? 0);
const SEED = Number(process.env.E2E_SEED ?? 1);

const LIVES = [
  ["the owner on a roast day", "ana", AT.roast],
  ["the owner on a pickup day", "ana", AT.counter],
  ["somebody of the staff", "jamie", AT.counter],
  ["the tablet of the shop", "tablet", AT.counter],
  ["whoever leads, on a day without a roast", "mia", AT.monday],
  ["the owner with a year of numbers", "ana", "2027-04-15T15:00:00Z"],
  ["whoever does the taxes", "theirAccountant", "2027-04-15T15:00:00Z"],
] as const;

for (const [i, [who, name, at]] of LIVES.entries())
  test(`at random: ${who}`, async ({ phone, given, browser }) => {
    test.skip(STEPS === 0, "Only with E2E_RANDOM.");
    test.setTimeout(60_000 + STEPS * 2500);
    const isNumbers = at.startsWith("2027-04-15");
    if (isNumbers) await given.ask("business");
    const n: Readonly<Record<string, string>> = isNumbers ? {} : await sixOrders(given);
    if (at !== AT.roast && !isNumbers)
      for (const x of ["Dana", "Owen", "Priya"]) await given.until(n[x] ?? "", "ready");
    if (!isNumbers) await phone.clock({ to: at });
    if (name === "theirAccountant") await makeAccountant(given);
    const begins = async () => {
      if (name === "tablet") await shopTablet(phone, browser, given, { place: "all" });
      else await workAs(phone, name === "theirAccountant" ? "mia" : name, isNumbers ? "/numbers" : undefined);
    };
    await begins();
    await pressAtRandom(phone.page, {
      seed: SEED * 100 + i,
      steps: STEPS,
      startAgain: begins,
      clock: () => phone.clock({ minutes: 20 }),
      stuck: (path) => path.startsWith("/start"),
      meanwhile: isNumbers
        ? []
        : [
            ...PEOPLE.slice(0, 3).map(
              ([email, called], x) =>
                () =>
                  byAnother(
                    phone,
                    browser,
                    given,
                    { email, name: called },
                    `POST /shop/orders/${n[["Dana", "Dana Webb", "Elena"][x] ?? ""]}/here`,
                    {
                      what: x === 1 ? "not_found" : "counter",
                    },
                  ),
            ),
            () =>
              given.order({ email: "new@example.com", name: "Noa Berg", lines: [{ coffee: COFFEE.brazil }] }),
            () =>
              byAnother(
                phone,
                browser,
                given,
                TEAM.ana,
                `POST /roaster/blue-door/orders/${n.Owen}/hand-over`,
                {
                  proof: "name",
                },
              ),
          ],
    });
  });
