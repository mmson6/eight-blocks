import { expect, test } from "../src/app";
import { only } from "../src/lists";
import { DANA } from "../src/test";

// The page of today, and what we tell somebody (App 2.1 to 2.7, 8.17, 8.18).

const GUJI = "blue-door/ethiopia-guji-hambela";

test("the first visit, without anything", async ({ phone }) => {
  await phone.open("/");
  await expect(phone.title("Today")).toBeVisible();
  await expect(phone.button(/^See it, \$/)).toBeVisible();
  await phone.see("2.5");
});

test("a coffee in the next roast, ready, at home, at its best, and running low", { tag: "@s31" }, async ({
  phone,
  given,
}) => {
  await phone.signIn();
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await phone.open("/");
  await expect(phone.text("Roasts Tuesday")).toBeVisible();
  await phone.see("2.2");

  await given.until(number, "ready");
  await phone.tellTime();
  await phone.open("/");
  await expect(phone.text("Your Guji Hambela is ready.")).toBeVisible();
  await phone.see("2.3");

  await phone.clock({ to: "2027-04-21T15:42:00Z" });
  await given.ask("handOver", { number });
  await phone.clock({ to: "2027-04-22T15:00:00Z" });
  await phone.open("/");
  await expect(phone.text("Nothing on the way.")).toBeVisible();
  await phone.see("2.6");

  await phone.clock({ to: "2027-04-27T13:00:00Z" });
  await phone.open("/");
  await expect(phone.text("Your Guji Hambela is at its best from today.")).toBeVisible();
  await phone.see("2.4");
  await phone.press("Start");
  await expect(phone.text(/^15 g coffee/)).toBeVisible();

  await phone.clock({ to: "2027-05-03T14:00:00Z" });
  await phone.open("/");
  await expect(phone.text(/^Your Guji Hambela runs out/)).toBeVisible();
  await phone.see("2.1");
});

test("what we told somebody, and what they want to hear", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await given.until(number, "ready");
  await phone.tellTime();
  await phone.open("/");
  await phone.press("Notices, new ones");
  await expect(phone.title("Notices")).toBeVisible();
  await expect(phone.text(/ready/)).toBeVisible();
  await phone.see("2.7");
  await phone.press("Notification settings");
  await expect(phone.title("Notifications")).toBeVisible();
  await phone.press("Turn on notifications");
  await expect(phone.text("They are not on yet.")).toHaveCount(0);
  await phone.see("8.17");
  const low = phone.page.getByRole("switch", { name: "About to run out" });
  await expect(low).not.toBeChecked();
  await low.click();
  await expect(low).toBeChecked();
  await expect
    .poll(async () => (await phone.page.request.get("/v1/shop/me/notices/topics")).json())
    .toMatchObject({
      topics: expect.arrayContaining([expect.objectContaining({ topic: "runs_out", on: true })]),
    });

  // The phone itself does not let them through.
  await phone.open("/notice-settings?notices=no");
  await expect(phone.text("Your phone is blocking them.")).toBeVisible();
  await phone.see("8.18");
  await given.mail(DANA, "ready");
});

test("the order of today stands on the lock screen, unless somebody does not want it there", {
  annotation: only("the switch for the lock screen"),
}, async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await given.until(number, "ready");
  await phone.clock({ to: "2027-04-21T15:00:00Z" });
  await phone.open("/notice-settings");
  const there = () =>
    phone.page.evaluate(() => (window as { onLockScreen?: readonly string[] }).onLockScreen ?? []);
  await expect.poll(there).toEqual([number]);
  await phone.press("Turn on notifications");
  const wanted = phone.page.getByRole("switch", { name: "On the lock screen" });
  await expect(wanted).toBeChecked();
  await wanted.click();
  await expect.poll(there).toEqual([]);
  // This browser forgets with each page that it may show notices. A phone does not.
  await phone.open("/notice-settings");
  await phone.press("Turn on notifications");
  await expect(phone.button("Turn on notifications")).toHaveCount(0);
  await expect(wanted).not.toBeChecked();
  expect(await there()).toEqual([]);
  await wanted.click();
  await expect.poll(there).toEqual([number]);
});

test("a notice that somebody presses opens what it is about", {
  annotation: only("a press on a notice"),
}, async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await given.until(number, "ready");
  await phone.tellTime();
  await phone.open("/");
  await phone.page.evaluate((opens) => {
    const { tapNotice } = window as unknown as { tapNotice: (t: object) => void };
    tapNotice({ id: "1", opens, kind: "ready", button: null, title: "Ready to pick up", body: "" });
  }, `/orders/${number}`);
  await expect(phone.text(/^Come by /)).toBeVisible();
});
