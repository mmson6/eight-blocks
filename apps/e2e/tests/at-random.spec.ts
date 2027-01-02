import { pressAtRandom } from "../src/at-random";
import { US } from "../src/ours";
import { GUJI, TEAM } from "../src/shop";
import { DANA, test } from "../src/test";

// Somebody who presses whatever is there, on the website. E2E_RANDOM=300 is so many presses for each of them, E2E_SEED another way. It is for whoever
// looks for mistakes, so no usual run has it.

const STEPS = Number(process.env.E2E_RANDOM ?? 0);
const SEED = Number(process.env.E2E_SEED ?? 1);

const LIVES = [
  ["somebody who has just come", null, "/chicago"],
  ["a customer", { email: DANA, name: "Dana Kim" }, "/orders"],
  ["the owner of a roastery", TEAM.ana, "/roaster/blue-door"],
  ["the owner, with the numbers", TEAM.ana, "/roaster/blue-door/numbers"],
  ["somebody of the staff", TEAM.jamie, "/roaster/blue-door"],
  ["one of us", { ...US.mike, passkey: true }, "/admin"],
] as const;

for (const [i, [who, person, first]] of LIVES.entries())
  test(`at random: ${who}`, async ({ page, given, stand }) => {
    test.skip(STEPS === 0, "Only with E2E_RANDOM.");
    test.setTimeout(60_000 + STEPS * 4000);
    await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
    const { number } = await given.order({ lines: [{ coffee: GUJI, quantity: 2 }] });
    await given.until(number, "ready");
    const begins = async () => {
      await page.context().clearCookies();
      if (person) await given.signedIn(page.context(), stand.url, person);
      await page.goto(first);
    };
    await begins();
    await pressAtRandom(page, {
      seed: SEED * 100 + 80 + i,
      steps: STEPS,
      startAgain: begins,
      clock: async () => void (await given.clock({ minutes: 20 })),
      stuck: (path) => (person ? path.startsWith("/sign-in") : false),
      meanwhile: [
        () => given.order({ email: "new@example.com", name: "Noa Berg", lines: [{ coffee: GUJI }] }),
        () => given.clock({ days: 1 }),
      ],
    });
  });
