import { test } from "../src/app";
import { pressAtRandom } from "../src/at-random";
import { DANA } from "../src/test";

// A customer who presses whatever is there. E2E_RANDOM=300 is so many presses for each of them, E2E_SEED another way through the app. It is for whoever
// looks for mistakes, so no usual run has it.

const STEPS = Number(process.env.E2E_RANDOM ?? 0);
const SEED = Number(process.env.E2E_SEED ?? 1);
const GUJI = "blue-door/ethiopia-guji-hambela";

const LIVES = [
  ["somebody who has just come", null],
  ["with a bag that waits at the shop", "ready"],
  ["with a box on its way", "shipped"],
  ["with a bag at home", "handed_over"],
] as const;

for (const [i, [who, status]] of LIVES.entries())
  test(`at random: ${who}`, async ({ phone, given }) => {
    test.skip(STEPS === 0, "Only with E2E_RANDOM.");
    test.setTimeout(60_000 + STEPS * 2500);
    if (status) {
      await phone.signIn();
      const { number } = await given.order({
        lines: [{ coffee: GUJI, quantity: 2 }],
        ...(status === "shipped" ? { ship: ["blue-door"] } : {}),
        everyWeeks: 2,
      });
      await given.until(number, status);
    }
    await phone.tellTime();
    const begins = async () => {
      if (status) await phone.signIn({ email: DANA, name: "Dana Kim" });
      await phone.open("/");
    };
    await begins();
    await pressAtRandom(phone.page, {
      seed: SEED * 100 + 50 + i,
      steps: STEPS,
      startAgain: begins,
      clock: () => phone.clock({ minutes: 20 }),
      stuck: (path) => /^\/(signin|start(\/|$))/.test(path),
      meanwhile: [
        () => given.order({ lines: [{ coffee: "blue-door/brazil-cerrado" }] }),
        () => phone.clock({ days: 1 }),
      ],
    });
  });
