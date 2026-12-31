import {
  AT,
  byAnother,
  expect,
  type Given,
  makeAccountant,
  type PhoneAtWork,
  STOPS,
  shopTablet,
  sixOrders,
  TEAM,
  test,
  workAs,
} from "../src/roasters";
import { GUJI, RWANDA } from "../src/shop";

// No signal in the back room, two taps for one bag, we are down, an old version, and somebody who is off the team (docs/FLOWS.md,
// situations 71, 100, 125 and 133).

async function twoOnTheShelf(given: Given): Promise<{ readonly dana: string; readonly sam: string }> {
  const dana = await given.order({
    email: "dana@example.com",
    name: "Dana Kim",
    lines: [{ coffee: GUJI }],
  });
  const sam = await given.order({ email: "sam@example.com", name: "Sam Ortiz", lines: [{ coffee: RWANDA }] });
  for (const { number } of [dana, sam]) await given.until(number, "ready");
  return { dana: dana.number, sam: sam.number };
}
const OURS = /\/v1\//;
/** We do not answer, and the internet is there. */
const silence = (phone: PhoneAtWork) => phone.page.route(OURS, (route) => route.abort("connectionrefused"));
/**
 * The back room has no signal. On a phone all pages of the app are there already. A browser would still fetch the next one, so only what we
 * would answer stays away.
 */
async function signal(phone: PhoneAtWork, isThere: boolean): Promise<void> {
  if (isThere) await phone.page.unroute(OURS);
  else await phone.page.route(OURS, (route) => route.abort("internetdisconnected"));
  await phone.page.evaluate((on) => {
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => on });
    window.dispatchEvent(new Event(on ? "online" : "offline"));
  }, isThere);
}
/** Nobody has touched it for so long, and it asks again and again. */
const wait = async (phone: PhoneAtWork, seconds: number) => {
  for (let i = 0; i < seconds; i += 5) await phone.page.clock.runFor(5000);
};

test("no signal: the list stays, a tap waits, and it goes out by itself", { tag: ["@s133"] }, async ({
  phone,
  given,
  browser,
}) => {
  const { dana } = await twoOnTheShelf(given);
  await workAs(phone, "ana", "/orders");
  await expect(phone.text("Sam O.")).toBeVisible();
  await signal(phone, false);
  await wait(phone, 25);
  await expect(phone.text(/^No signal\. Last updated at/)).toBeVisible();
  await phone.press(/Dana K\./);
  await phone.press("Hand over");
  await wait(phone, 10);
  await expect(phone.text("Dana has the coffee.")).toBeVisible();
  if (!phone.isTablet) await phone.press("Done");
  await expect(phone.text(/1 tap is saved here/)).toBeVisible();
  await expect(phone.text(/Not sent yet/)).toBeVisible();
  await phone.see("10.1");
  await phone.press(/What can I do\?/);
  await expect(phone.text(/is the Wi-Fi on/)).toBeVisible();
  await signal(phone, true);
  await wait(phone, 25);
  const order = () => byAnother(phone, browser, given, TEAM.mia, `GET /roaster/blue-door/orders/${dana}`);
  await expect.poll(async () => JSON.stringify(await order())).toContain("handed_over");
});

test("the signal goes while the lists are on their way: the line at the top says so all the same", {
  tag: ["@s133"],
}, async ({ phone, given, browser }) => {
  const { dana } = await twoOnTheShelf(given);
  await workAs(phone, "ana", "/orders");
  await expect(phone.text("Sam O.")).toBeVisible();
  // Mia hands a bag over at the counter. So every list is asked anew here, and nothing of it arrives.
  let asked = 0;
  await phone.page.route(/\/v1\/roaster\/blue-door\/(today|orders|work)/, () => {
    asked++;
  });
  await byAnother(phone, browser, given, TEAM.mia, "POST /roaster/blue-door/taps", {
    taps: [
      {
        what: "hand_over",
        numbers: [dana],
        proof: "name",
        code: null,
        idSeen: false,
        id: "5f0f8c1e-6f0a-4f7e-9d61-0d6f6f2f7a11",
        ago: 0,
      },
    ],
  });
  await wait(phone, 25);
  await expect.poll(() => asked).toBeGreaterThan(0);
  await signal(phone, false);
  await wait(phone, 60);
  await expect(phone.text(/^No signal\. Last updated at/)).toBeVisible();
});

test("no signal: whoever has the coffee does not stand at the counter anymore", {
  tag: ["@s113", "@s133"],
}, async ({ phone, given, browser }) => {
  const { dana, sam } = await twoOnTheShelf(given);
  await phone.clock({ to: AT.counter });
  const path = `/order/${sam}`;
  if (phone.isTablet) await shopTablet(phone, browser, given, { place: "counter", path });
  else await workAs(phone, "jamie", path);
  await expect(phone.title("Sam Ortiz")).toBeVisible();
  const DANA = { email: "dana@example.com", name: "Dana Kim" };
  await byAnother(phone, browser, given, DANA, `POST /shop/orders/${dana}/here`, { what: "counter" });
  await wait(phone, 25);
  const line = phone.page.getByRole("alert").filter({ hasText: "Dana K. is at the counter" });
  await expect(line).toBeVisible();
  await signal(phone, false);
  await wait(phone, 25);
  await phone.press(/^Dana K\. is at the counter/);
  await expect(phone.title("Dana Kim")).toBeVisible();
  await expect(line).toBeHidden();
  await phone.press("Hand over");
  await wait(phone, 10);
  await expect(phone.text("Dana has the coffee.")).toBeVisible();
  await phone.press("Done");
  // Nobody has told our server yet, and still the counter is empty: no ring, no line, and nobody under “Here now”.
  await expect(phone.text(/Not sent yet/)).toBeVisible();
  await wait(phone, 25);
  await expect(phone.page.getByRole("alertdialog")).toBeHidden();
  await expect(line).toBeHidden();
  await expect(phone.text("Here now")).toBeHidden();
  await signal(phone, true);
  await wait(phone, 25);
  await expect(phone.text(/Not sent yet/)).toBeHidden();
  await expect(phone.text("Dana K.")).toBeHidden();
  await expect(phone.text("Sam O.")).toBeVisible();
});

test("a receipt is photographed without a signal, and the paper can go", { tag: ["@s133"] }, async ({
  phone,
  given,
}) => {
  await given.ask("business");
  await workAs(phone, "ana", "/costs");
  await expect(phone.title("Costs in April")).toBeVisible();
  await phone.press(/^Photo of a receipt/);
  await expect(phone.text("Put the whole receipt in the picture.")).toBeVisible();
  await phone.page.waitForFunction(() => (document.querySelector("video")?.readyState ?? 0) >= 2);
  await signal(phone, false);
  await phone.press("Take the picture");
  await expect(phone.text(/^There is no signal\. The picture stays here/)).toBeVisible({ timeout: 20_000 });
  await expect(phone.text(/^1 receipt waits on this device for a signal/)).toBeVisible();
  await signal(phone, true);
  await wait(phone, 25);
  await expect(phone.text(/^1 receipt waits on this device/)).toHaveCount(0);
  await expect(phone.text("A photo waits for your yes").first()).toBeVisible();
});

test("called away in the middle of a message: a line on the first page leads back to it", {
  tag: ["@s133"],
}, async ({ phone, given }) => {
  const { dana } = await twoOnTheShelf(given);
  await workAs(phone, "ana", `/write/${dana}`);
  await phone.press("Running late");
  await expect(phone.page.getByLabel("Your message").last()).toHaveValue(
    /^We are running a little late today/,
  );
  await phone.type("Your message", "Your bag is ready from two");
  // The system closes the app, and later she opens it again.
  await phone.page.waitForTimeout(600);
  await wait(phone, 5);
  await phone.open("/");
  await phone.press(/^Go on where you were/);
  await expect(phone.page.getByLabel("Your message").last()).toHaveValue("Your bag is ready from two");
  await phone.press("Send it");
  // The field is empty at once, and what this device has kept of it is gone as well.
  await expect(phone.page.getByLabel("Your message").last()).toHaveValue("");
  await phone.open("/");
  await expect(phone.button(/^Go on where you were/)).toHaveCount(0);
});

test("two of them handed over the same bag", { tag: ["@s133"] }, async ({ phone, given, browser }) => {
  const { sam } = await twoOnTheShelf(given);
  await workAs(phone, "ana", "/orders");
  await phone.press(/Sam O\./);
  await signal(phone, false);
  await phone.press("Hand over");
  await wait(phone, 10);
  await byAnother(phone, browser, given, TEAM.mia, `POST /roaster/blue-door/orders/${sam}/hand-over`, {
    proof: "name",
  });
  await wait(phone, 150);
  await signal(phone, true);
  await wait(phone, 25);
  await phone.open("/orders");
  await expect(phone.title("Two of you handed over Sam’s bag.")).toBeVisible();
  await expect(phone.text(/^Mia at /)).toBeVisible();
  await phone.see("10.2");
  await phone.press("It was the same bag");
  await expect(phone.title("Two of you handed over Sam’s bag.")).toHaveCount(0);
});

test("we are down, and the names are still there", { tag: ["@s100"] }, async ({ phone, given }) => {
  await twoOnTheShelf(given);
  await workAs(phone, "ana", "/orders");
  await expect(phone.text("Sam O.")).toBeVisible();
  await phone.open("/");
  await expect(phone.page.getByRole("tab", { name: /^Today/ })).toBeVisible();
  await silence(phone);
  await wait(phone, 20);
  // Whenever we bring a new version our server is gone for a few seconds. Nobody has to read of it.
  await expect(phone.title("It is us, not you.")).toHaveCount(0);
  await wait(phone, 40);
  await expect(phone.title("It is us, not you.")).toBeVisible();
  await phone.see("10.5");
  await phone.press(/^Who can pick up today/);
  await expect(phone.text("Sam O.")).toBeVisible();
  await expect(phone.text(/^It is us, not you\. Last updated at/)).toBeVisible();
  await phone.page.unroute(OURS);
  await wait(phone, 25);
  await expect(phone.text(/^It is us, not you\./)).toHaveCount(0);
});

test("a page stops where it should not: all others go on, and it comes back", {
  tag: "@s90",
  annotation: STOPS,
}, async ({ phone, given }) => {
  const { Dana = "" } = await sixOrders(given);
  await given.until(Dana, "ready");
  await workAs(phone, "ana");
  // An answer of ours that this version cannot read.
  const theirs = /\/orders\/EB-\d+$/;
  await phone.page.route(theirs, async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, json: { ...(await answer.json()), history: null } });
  });
  await phone.open(`/order/${Dana}?more=yes`);
  await expect(phone.text("This did not load.")).toBeVisible();
  await phone.isSound();
  // Beside it on a tablet everybody can still be handed their coffee. On a phone it says where to go.
  if (phone.isTablet) await expect(phone.button(/^Dana K/)).toBeVisible();
  else {
    await phone.press("Go to Today");
    await expect(phone.text("Next roast")).toBeVisible();
    await phone.tab("Orders");
    await expect(phone.button(/^Dana K/)).toBeVisible();
    await phone.open(`/order/${Dana}?more=yes`);
  }
  await phone.page.unroute(theirs);
  await phone.press("Try again");
  await expect(phone.text("Print the sticker again")).toBeVisible();
});

test("an address that this version does not know: a page of ours, and a way on", { tag: "@s90" }, async ({
  phone,
}) => {
  await workAs(phone, "ana");
  await phone.open("/from-another-time");
  await expect(phone.text("This is not here anymore.")).toBeVisible();
  await expect(phone.page.getByText("Unmatched Route")).toHaveCount(0);
  await phone.press("Go to Today");
  await expect(phone.page).toHaveURL(/\/$/);
  await expect(phone.page.getByText("This is not here anymore.")).toHaveCount(0);
  await phone.isSound();
});

test("whoever does the taxes: we are there, their bell opens, and nobody asks them to hand over", {
  tag: ["@s90", "@s100"],
}, async ({ phone, given }) => {
  await given.ask("business");
  await makeAccountant(given);
  await workAs(phone, "mia");
  await expect(phone.text("Sold since Monday")).toBeVisible();
  await wait(phone, 75);
  await expect(phone.text(/^It is us, not you\./)).toHaveCount(0);
  if (phone.isTablet) await phone.press(/^What happened/);
  else await phone.open("/notices");
  await expect(phone.text("Nothing new. When we answer you, it stands here for two weeks.")).toBeVisible();
  // Behind the name of the shop: what they need, and nothing that rings.
  await phone.open("/shop");
  await expect(phone.page.getByText("QR code").first()).toBeVisible();
  await expect(phone.page.getByText(/^(Alerts|Printers|Roast days|Closed today)$/)).toHaveCount(0);
  await phone.open("/shop/me");
  await expect(phone.page.getByText("Your account")).toBeVisible();
  await expect(phone.button("Sign out")).toBeVisible();
  await expect(phone.page.getByText("Alerts")).toHaveCount(0);
  // An old link. Its button leads to where they work.
  await phone.open("/payout/00000000-0000-4000-8000-000000000000");
  await phone.press("Go to Numbers");
  await expect(phone.text("Sold since Monday")).toBeVisible();
  // We are down. What they have not seen before does not come, and nobody speaks of bags to them.
  await given.down(true);
  await wait(phone, 60);
  await phone.press(/^Payouts/);
  await expect(phone.text("It is us, not you.")).toBeVisible();
  await expect(phone.page.getByText(/[Hh]and (bags )?over/)).toHaveCount(0);
  await given.down(false);
});

test("nothing is on the tablet yet, and there is no signal: it says so, and goes on by itself", {
  tag: ["@s133"],
}, async ({ phone, given, browser }) => {
  await twoOnTheShelf(given);
  await shopTablet(phone, browser, given, { place: "all", path: "/start" });
  // As after an update that changed our answers.
  await phone.page.evaluate(() => localStorage.removeItem("answers"));
  await signal(phone, false);
  await phone.page.goto("/orders");
  await expect(phone.text("This needs a signal once.")).toBeVisible({ timeout: 15_000 });
  await phone.isSound();
  await signal(phone, true);
  await wait(phone, 20);
  await expect(phone.text("This needs a signal once.")).toHaveCount(0);
  await expect(phone.text("Sam O.")).toBeVisible();
});

test("an old version still hands over, and says that there is a new one", { tag: ["@s100"] }, async ({
  phone,
  given,
}) => {
  await twoOnTheShelf(given);
  await workAs(phone, "ana", "/shop/pickup");
  await given.ask("oldestApp", { version: "9.0.0", app: "roaster" });
  await phone.page.getByRole("switch", { name: "Ask for the code each time" }).click();
  await expect(phone.text("This version is old.")).toBeVisible();
  await phone.see("10.4");
  await phone.press(phone.isTablet ? "After we close" : "Later. There are customers here");
  await expect(phone.text("This version is old.")).toHaveCount(0);
  await expect(phone.text("This needs the new version of the app.")).toBeVisible();
  await phone.open("/orders");
  await phone.press(/Dana K\./);
  await phone.press("Hand over");
  await expect(phone.text("Dana has the coffee.")).toBeVisible();
});

test("somebody is off the team, and a tablet is signed out from far away", {
  tag: ["@s71", "@s125"],
}, async ({ phone, given, browser }) => {
  await twoOnTheShelf(given);
  if (phone.isTablet) {
    const id = await shopTablet(phone, browser, given, { place: "counter", path: "/orders" });
    await expect(phone.text("Sam O.")).toBeVisible();
    await byAnother(phone, browser, given, TEAM.ana, `DELETE /roaster/blue-door/devices/${id}`);
    await wait(phone, 25);
    await expect(phone.title(/^Somebody signed this .* out\.$/)).toBeVisible();
    await phone.see("10.3");
    await phone.press("Add it again");
    await expect(phone.title("Scan it with your phone.")).toBeVisible();
    return;
  }
  await workAs(phone, "jamie", "/orders");
  await expect(phone.text("Sam O.")).toBeVisible();
  const { people } = await byAnother<{ people: { id: string; name: string }[] }>(
    phone,
    browser,
    given,
    TEAM.ana,
    "GET /roaster/blue-door/team",
  );
  const jamie = people.find((p) => p.name.startsWith("Jamie"))?.id ?? "";
  await byAnother(phone, browser, given, TEAM.ana, `DELETE /roaster/blue-door/team/${jamie}`);
  await wait(phone, 45);
  await expect(phone.title("You are no longer on the team of Blue Door.")).toBeVisible();
  await phone.see("10.3");
  await expect(phone.text("Sam O.")).toHaveCount(0);
});

test("what reaches a customer leaves ten seconds later, and until then it can be taken back", {
  tag: ["@s69"],
}, async ({ phone, given, browser }) => {
  const n = await sixOrders(given);
  await phone.clock({ to: AT.roast });
  await workAs(phone, "ana", "/orders?show=roast");
  const asks = async (first: string) => {
    await phone.press(/^We cannot make it/);
    await phone.pick("The roaster broke down");
    await phone.press(`Ask ${first}`);
  };
  const isAsked = async (number = "") =>
    JSON.stringify(
      await byAnother(phone, browser, given, TEAM.mia, `GET /roaster/blue-door/orders/${number}`),
    ).includes('"asks":{');
  await phone.press(/^Owen L\./);
  await asks("Owen");
  await expect(phone.text(/^We ask Owen in \d+ seconds\.$/)).toBeVisible();
  // Nobody can ask him twice, and the list says it already.
  await expect(phone.page.getByText("We cannot make it").filter({ visible: true })).toHaveCount(0);
  if (!phone.isTablet || phone.isUpright) await phone.press("Back");
  await expect(phone.button(/^Owen L\..*We asked them/)).toBeVisible();
  await phone.see("10.6");
  await phone.press("Undo");
  await expect(phone.text(/^We ask Owen in/)).toHaveCount(0);
  await wait(phone, 15);
  expect(await isAsked(n.Owen)).toBe(false);
  await expect(phone.button(/^Owen L\..*We asked them/)).toHaveCount(0);

  // The next thing with such a clock sends the one before.
  await phone.open(`/order/${n.Owen}`);
  await asks("Owen");
  await expect(phone.text(/^We ask Owen in/)).toBeVisible();
  await phone.open(`/write/${n.Sam}`);
  await expect.poll(() => isAsked(n.Owen)).toBe(true);

  // Somebody writes in the basement. It goes out when there is a signal again, also after the app was closed.
  await expect(phone.text("Write to Sam")).toBeVisible();
  await signal(phone, false);
  await phone.type("Your message", "Hi Sam, your bag is ready at noon.");
  await phone.press("Send it");
  await wait(phone, 15);
  await expect(phone.text("Goes out as soon as there is a signal")).toBeVisible();
  await signal(phone, true);
  await wait(phone, 25);
  await expect(phone.text("Goes out as soon as there is a signal")).toHaveCount(0);
  await expect(phone.text("Hi Sam, your bag is ready at noon.")).toBeVisible();
  await given.mail("sam@example.com", "line_from_shop");
});
