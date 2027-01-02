import { readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { only } from "../src/lists";
import { Maestro, ROASTER_FLOWS } from "../src/maestro";
import { expect, test, workAs } from "../src/roasters";

// The flows for a simulator (apps/roasters/flows), played in the browser. What only a phone shows is not in it, but every word that they tap is.

test.describe("the flows", () => {
  test.use({ isNew: true });
  for (const file of readdirSync(ROASTER_FLOWS).filter((name) => name.endsWith(".yaml")))
    test(`the flow ${file}`, {
      annotation: only("Every word that the flows for a simulator tap is there."),
    }, async ({ phone }) => {
      test.slow();
      await new Maestro(phone).play(path.join(ROASTER_FLOWS, file));
    });
});

interface Walk {
  readonly before: (
    given: (wish: string, body?: object) => Promise<unknown>,
  ) => Promise<{ readonly number: string; readonly id: string }>;
  readonly pages: (facts: {
    readonly number: string;
    readonly id: string;
  }) => Readonly<Record<string, string>>;
}

test("every page that a simulated phone photographs has something on it", {
  annotation: only("The list of pages for the simulator is not out of date."),
}, async ({ phone }) => {
  test.slow();
  const walk = (await import(pathToFileURL(path.join(ROASTER_FLOWS, "pages.mjs")).href)) as Walk;
  const facts = await walk.before(async (wish, body = {}) => {
    const answer = await fetch(`${phone.url}/test/${wish}`, { method: "POST", body: JSON.stringify(body) });
    expect(answer.ok, wish).toBe(true);
    return answer.json();
  });
  await phone.tellTime();
  await workAs(phone, "ana");
  for (const [name, page] of Object.entries(walk.pages(facts))) {
    await phone.open(page);
    await expect(
      phone.page.getByText(/not here anymore|not in the roast anymore|no page here/),
      name,
    ).toHaveCount(0);
  }
});
