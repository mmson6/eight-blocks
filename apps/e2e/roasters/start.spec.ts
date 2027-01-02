import type { Browser } from "@playwright/test";
import { only } from "../src/lists";
import {
  byAnother,
  expect,
  type Given,
  type PhoneAtWork,
  shopTablet,
  TEAM,
  test,
  workAs,
} from "../src/roasters";
import { GUJI } from "../src/shop";

const DANA = { email: "dana@example.com", name: "Dana Kim" };

// The way into the app for roasteries: a person with their own phone, an invite, and a tablet that belongs to the shop (docs/FLOWS.md, 125, 126).

async function newHere(phone: PhoneAtWork, path = "/"): Promise<void> {
  await phone.page.context().clearCookies();
  await phone.open(path);
}
const codeFrom = async (given: Given, to: string, template: string): Promise<string> =>
  /\b(\d{3}) ?(\d{3})\b/
    .exec((await given.mail(to, template)).text)
    ?.slice(1)
    .join("") ?? "";
const typeCode = (phone: PhoneAtWork, code: string) =>
  phone.page.getByLabel("Code from the email, 6 numbers").pressSequentially(code);

test("somebody of the team signs in with a code", { tag: ["@s3"] }, async ({ phone, given }) => {
  await phone.hasAppleAndGoogle();
  await newHere(phone, "/?ways=yes");
  if (phone.isTablet) {
    await expect(phone.title(/^Whose .* is this\?$/)).toBeVisible();
    await expect(phone.text("Not with us yet?")).toHaveCount(0);
  } else await expect(phone.title(/^Your roastery,\s+in your pocket\.$/)).toBeVisible();
  // For somebody with an Android phone Apple has no window.
  await expect(phone.button("Continue with Apple")).toHaveCount(phone.by(1, 0));
  await expect(phone.button("Continue with Google")).toBeVisible();
  await phone.see(phone.isTablet ? "12.1" : "1.1");
  await phone.press("Continue with email");
  await phone.type("Email", "ana@");
  await phone.press("Email me a code");
  await expect(phone.page.getByRole("alert")).toBeVisible();
  await phone.type("Email", TEAM.ana.email);
  await phone.press("Email me a code");
  await expect(phone.title("Enter the code")).toBeVisible();
  await phone.see("1.2");
  await typeCode(phone, await codeFrom(given, TEAM.ana.email, "sign_in_code"));
  await expect(phone.title("What should reach you here?")).toBeVisible();
  await phone.see("1.6");
  await phone.page.getByRole("switch", { name: "Every new order" }).click();
  await phone.press("Allow notices");
  await expect(phone.page.getByRole("tab", { name: /^Today/ })).toBeVisible();
  // It counts from now on, also after the app was closed.
  await phone.open("/shop/alerts");
  await expect(phone.page.getByRole("switch", { name: "Every new order" })).toBeChecked();
});

test("somebody who is on no team", { tag: ["@s3"] }, async ({ phone, given }) => {
  await phone.page.context().clearCookies();
  await given.signedIn(phone.page.context(), phone.url, { email: "lee@example.com", name: "Lee Park" });
  await phone.open("/");
  await expect(phone.title("This app is for the people behind the counter.")).toBeVisible();
  await expect(phone.text("lee@example.com is not on the team of any roastery.")).toBeVisible();
  await phone.see("1.4");
  await phone.press("Use another email");
  await expect(phone.title(phone.isTablet ? /^Whose/ : /^Your roastery/)).toBeVisible();
});

test("an invite: who asks, as what, and one tap", { tag: ["@s71"] }, async ({ phone, given, browser }) => {
  const { url } = await byAnother<{ url: string }>(
    phone,
    browser,
    given,
    TEAM.ana,
    "POST /roaster/blue-door/team/invites",
    { email: "leo@bluedoorroasters.example", role: "staff" },
  );
  const link = url.split("/join/")[1] ?? "";
  await newHere(phone, `/start/invited?link=${encodeURIComponent(link)}`);
  await expect(phone.title("Ana wants you on the team of Blue Door.")).toBeVisible();
  await expect(phone.text("Hand bags over, and print labels")).toBeVisible();
  await phone.see("1.5");
  await phone.press("Join");
  await expect(phone.title("Enter the code")).toBeVisible();
  await typeCode(phone, await codeFrom(given, "leo@bluedoorroasters.example", "sign_in_code"));
  await expect(phone.title("What should reach you here?")).toBeVisible();
  await phone.press("Only by email");
  await expect(phone.page.getByRole("tab", { name: /^Today/ })).toBeVisible();
  await expect(phone.page.getByRole("tab", { name: /^Numbers/ })).toHaveCount(0);
  // The same link once more says that they are in.
  await phone.open(`/start/invited?link=${encodeURIComponent(link)}`);
  await expect(phone.title("You are on the team of Blue Door already.")).toBeVisible();
});

test("on the shop’s own tablet: an invite, and the code of another new tablet, belong on somebody’s own phone", {
  annotation: only("A shared tablet never becomes the one of a person by a link."),
  tag: ["@s71", "@s125"],
}, async ({ phone, given, browser }) => {
  test.skip(!phone.isTablet, "It is about the tablet of the shop.");
  const { url } = await byAnother<{ url: string }>(
    phone,
    browser,
    given,
    TEAM.ana,
    "POST /roaster/blue-door/team/invites",
    { email: "leo@bluedoorroasters.example", role: "staff" },
  );
  await shopTablet(phone, browser, given, { place: "counter" });
  // The email came to the address of the shop, and somebody opens it right here.
  await phone.open(`/start/invited?link=${encodeURIComponent(url.split("/join/")[1] ?? "")}`);
  await expect(phone.title("This invite is for your own phone.")).toBeVisible();
  await phone.isSound();
  await phone.press("Go on");
  // It still belongs to the shop, and stands where it stood.
  await expect(phone.button("This tablet: Counter")).toBeVisible();
  // Its camera has read the code of the next new one.
  await phone.open("/add-tablet?code=K7M2QX");
  await expect(phone.title("Only an owner or a manager adds a tablet.")).toBeVisible();
  await phone.isSound();
  await phone.press("It is me");
  await expect(phone.page.getByRole("dialog", { name: "Who are you?" })).toBeVisible();
});

test("somebody works for two shops: which one, and the other one behind its name", { tag: ["@s71"] }, async ({
  phone,
  given,
}) => {
  await given.ask("almostOpen", { listing: "halsted-street-coffee", ...TEAM.ana, asks: false });
  await phone.page.context().clearCookies();
  await phone.signIn(TEAM.ana);
  await phone.open("/");
  await expect(phone.title("Which shop?")).toBeVisible();
  await phone.see("1.3");
  await phone.press(/^Blue Door/);
  await expect(phone.page.getByRole("tab", { name: /^Today/ })).toBeVisible();
  await expect(phone.title(/until you open\.$/)).toHaveCount(0);
  // Every page and every sheet says for which of the two it is, so that nobody pauses the wrong one.
  if (!phone.isTablet) {
    await phone.open("/shop/pause");
    await expect(phone.title("Pause new orders")).toBeVisible();
    await expect(phone.text("Blue Door")).toBeVisible();
    await phone.isSound();
  }
  await phone.open("/other-hours");
  await expect(phone.page.getByRole("dialog").getByText("Blue Door", { exact: true })).toBeVisible();
  await phone.isSound();
  // Three o'clock is no other hour on a day that ends at three.
  await expect(phone.button("Close at 3:00 pm today")).toBeDisabled();
  await phone.press("Earlier");
  await expect(phone.button("Close at 2:30 pm today")).toBeEnabled();
  await phone.open("/");
  await phone.press(/^Blue Door\. Takes orders/);
  await phone.press("Another shop");
  await phone.press(/^Halsted Street/);
  await expect(phone.title(/until you open\.$/)).toBeVisible();
  // It stays with this phone.
  await phone.open("/");
  await expect(phone.title(/until you open\.$/)).toBeVisible();
});

async function letIn(phone: PhoneAtWork, browser: Browser, given: Given, code: string): Promise<void> {
  await byAnother(phone, browser, given, TEAM.ana, "POST /roaster/blue-door/devices", { code });
}

/** A phone of the shop is carried around. So nobody asks where it stands, and it rings with its notices (rule 86). */
async function isThePhoneOfAll(phone: PhoneAtWork, browser: Browser, given: Given): Promise<void> {
  await expect(phone.title("Should it ring?")).toBeVisible();
  await phone.isSound();
  await phone.press("Not on this phone");
  await expect(phone.page.getByRole("tab", { name: /^Orders/ })).toBeVisible();
  await expect(phone.page.getByRole("tab", { name: /^Numbers/ })).toHaveCount(0);
  await phone.press("This phone of the shop");
  await expect(phone.text("The shop’s phone")).toBeVisible();
  await expect(phone.button(/^It does not ring/)).toBeVisible();
  await expect(phone.button(/^Where it is/)).toHaveCount(0);
  await phone.isSound();

  // In the list of the owner it stands beside the tablets, and is not called silent when it lies in a pocket.
  const list = await byAnother<{
    devices: { kind: string; canRing: boolean | null; place: string | null }[];
  }>(phone, browser, given, TEAM.ana, "GET /roaster/blue-door/devices");
  expect(list.devices).toMatchObject([{ kind: "phone", canRing: false, place: null }]);

  // "It is me" works on it as well, and says how long.
  await phone.press(/^It is me/);
  await phone.page.getByRole("dialog", { name: "Who are you?" }).getByRole("button", { name: "Ana" }).click();
  await expect(phone.page.getByRole("dialog", { name: "Look at your phone, Ana." })).toBeVisible();
  const hers = await byAnother<{ itsMe: { id: string } }>(
    phone,
    browser,
    given,
    TEAM.ana,
    "POST /roaster/blue-door/pulse",
    {},
  );
  await byAnother(phone, browser, given, TEAM.ana, `POST /shop/me/its-me/${hers.itsMe.id}`, { isMe: true });
  const hersIsOpen = phone.page
    .getByRole("timer", { name: /^Ana, \d+:\d\d left$/ })
    .filter({ visible: true });
  await expect(hersIsOpen).toBeVisible();
  await expect(phone.button(/^It is me/)).toHaveCount(0);
  await phone.press("Back");
  await expect(hersIsOpen).toBeVisible();
  await phone.page.getByRole("tab", { name: /^Numbers/ }).click();
  await expect(phone.title("Numbers")).toBeVisible();
  await phone.press(/^End/);
  await expect(phone.page.getByRole("tab", { name: /^Numbers/ })).toHaveCount(0);
}

test("a tablet that belongs to the shop, or an old phone", { tag: ["@s125"] }, async ({
  phone,
  given,
  browser,
}) => {
  await newHere(phone);
  await phone.press(phone.isTablet ? /^The shop’s/ : "This is the shop’s phone");
  await expect(
    phone.title(phone.isTablet ? "Scan it with your phone." : "Scan it with your own phone."),
  ).toBeVisible();
  await expect(phone.page.getByRole("img", { name: "Code of this device" })).toBeVisible();
  await phone.see(phone.isTablet ? "12.2" : "1.7");
  const code = (
    /type (\w{3}) (\w{3})\./.exec((await phone.text(/phone here\? Open/).textContent()) ?? "") ?? []
  )
    .slice(1)
    .join("");
  await letIn(phone, browser, given, code);
  if (!phone.isTablet) return isThePhoneOfAll(phone, browser, given);
  await expect(phone.title("Where will it be?")).toBeVisible();
  await phone.see("12.3");
  await phone.pick(/^At the counter/);
  await expect(phone.title("Let it ring once.")).toBeVisible();
  await phone.press("Ring");
  await expect(phone.page.getByRole("button", { name: "I hear it" })).toBeVisible();
  await phone.see("12.4");
  await phone.press("Too quiet");
  await expect(phone.text(/^Turn the volume up at its edge/)).toBeVisible();
  await phone.press("I hear it");
  await expect(phone.page.getByRole("tab", { name: /^Orders/ })).toBeVisible();
  await expect(phone.page.getByRole("tab", { name: /^Numbers/ })).toHaveCount(0);
});

test("“It is me”: ten minutes of numbers, after a yes on her own phone", { tag: ["@s126"] }, async ({
  phone,
  given,
  browser,
}) => {
  test.skip(!phone.isTablet, "Only a tablet of the shop asks.");
  await given.ask("business");
  await phone.clock({ to: "2027-04-23T20:12:00Z" });
  await shopTablet(phone, browser, given, { place: "counter" });
  await phone.press("This tablet: Counter");
  await expect(phone.text("At the counter")).toBeVisible();
  await phone.see("12.15");
  await phone.press(/^It is me/);
  const asks = phone.page.getByRole("dialog", { name: "Who are you?" });
  await expect(asks).toBeVisible();
  await asks.getByRole("button", { name: "Mia" }).click();
  await expect(phone.page.getByRole("dialog", { name: "Look at your phone, Mia." })).toBeVisible();
  const mias = await byAnother<{ itsMe: { id: string } }>(
    phone,
    browser,
    given,
    TEAM.mia,
    "POST /roaster/blue-door/pulse",
    {},
  );
  await byAnother(phone, browser, given, TEAM.mia, `POST /shop/me/its-me/${mias.itsMe.id}`, { isMe: false });
  await expect(phone.page.getByText("Mia said no.")).toBeVisible();
  await phone.page.getByRole("button", { name: "Ana" }).click();
  await expect(phone.page.getByRole("dialog", { name: "Look at your phone, Ana." })).toBeVisible();
  await phone.see("12.17");
  const hers = await byAnother<{ itsMe: { id: string } }>(
    phone,
    browser,
    given,
    TEAM.ana,
    "POST /roaster/blue-door/pulse",
    {},
  );
  await byAnother(phone, browser, given, TEAM.ana, `POST /shop/me/its-me/${hers.itsMe.id}`, { isMe: true });
  await expect(phone.page.getByRole("timer", { name: /^Ana, \d+:\d\d left$/ })).toBeVisible();
  await phone.page.getByRole("tab", { name: /^Numbers/ }).click();
  await expect(phone.title("Numbers")).toBeVisible();
  await expect(phone.text("Sold since Monday")).toBeVisible();
  await phone.see("12.8");
  await phone.press(/^End/);
  await expect(phone.page.getByRole("tab", { name: /^Numbers/ })).toHaveCount(0);
});

test("her phone is at home: six numbers by email", { tag: ["@s126"] }, async ({ phone, given, browser }) => {
  test.skip(!phone.isTablet, "Only a tablet of the shop asks.");
  await shopTablet(phone, browser, given, { place: "counter", path: "/its-me" });
  await phone.page.getByRole("button", { name: "Ana" }).click();
  await phone.press(/^My phone is not here/);
  await expect(phone.page.getByRole("dialog", { name: "Six numbers from your email" })).toBeVisible();
  const code = await codeFrom(given, TEAM.ana.email, "is_it_you_code");
  await typeCode(phone, code === "000000" ? "111111" : "000000");
  await expect(phone.page.getByText(/^That code is not right/)).toBeVisible();
  await phone.page.getByLabel("Code from the email, 6 numbers").fill("");
  await typeCode(phone, code);
  await expect(phone.page.getByRole("timer", { name: /^Ana, \d+:\d\d left$/ })).toBeVisible();

  // The bank wants a sign-in of its own. That would stay on the tablet, so the page goes to Ana, and so does a file with amounts.
  const press = (link: string) =>
    phone.page.evaluate((to) => window.dispatchEvent(new CustomEvent("link", { detail: to })), link);
  // (A new start of the app would end "It is me", so a notice opens the page here.)
  await phone.page.evaluate(() =>
    (globalThis as unknown as { tapNotice(t: object): void }).tapNotice({
      id: "bank",
      opens: "/roaster/blue-door/open/bank",
      kind: "bank",
      button: null,
      title: "",
      body: "",
      data: {},
    }),
  );
  await expect(phone.page.getByTestId("inside")).toBeVisible();
  await expect(phone.button("Open it in the browser")).toHaveCount(0);
  await press("https://connect.stripe.com/setup/c/acct_blue_door");
  await expect(phone.text("This one belongs on your own phone.")).toBeVisible();
  await expect(phone.text(/^connect\.stripe\.com wants you to sign in/)).toBeVisible();
  await phone.isSound();
  await phone.press("Send it to me");
  await expect(phone.text("It is on its way to you.")).toBeVisible();
  await phone.press("Done");
  const letter = await given.mail(TEAM.ana.email, "go_on_here");
  expect(letter.text).toContain("/roaster/blue-door/open/bank");
  await press(`${phone.url}/roaster/blue-door/tax/year/folder?year=2026`);
  await expect(phone.text("This file goes to your email.")).toBeVisible();
  await phone.press("Back to the page");
  await expect(phone.page.getByTestId("inside")).toBeVisible();
});

test("the question waits in her own app as well", { tag: ["@s126"] }, async ({ phone, given, browser }) => {
  const hers = await browser.newContext();
  await workAs(phone, "ana");
  // Somebody at the counter says that she is Ana.
  const secret = `made-up-by-the-test-${Date.now()}-${Math.random()}`;
  const app = { "x-app": "roaster-ios 1.0.0" };
  const asks = await hers.request.post(`${phone.url}/v1/roaster-devices`, {
    headers: app,
    data: { kind: "tablet", platform: "ios", model: "iPad", secret },
  });
  const { id, code } = (await asks.json()) as { id: string; code: string };
  await letIn(phone, browser, given, code);
  await hers.request.post(`${phone.url}/v1/auth/sign-in/device`, { headers: app, data: { id, secret } });
  const people = (await (
    await hers.request.get(`${phone.url}/v1/roaster/blue-door/device/people`, { headers: app })
  ).json()) as { id: string; name: string }[];
  const said = await hers.request.post(`${phone.url}/v1/roaster/blue-door/device/its-me`, {
    headers: { ...app, "idempotency-key": crypto.randomUUID() },
    data: { person: people.find((p) => p.name === "Ana")?.id },
  });
  expect(said.ok(), await said.text()).toBe(true);
  await phone.open("/");
  await expect(phone.page.getByRole("alertdialog", { name: "Is it you, at the counter?" })).toBeVisible();
  await phone.see("8.15");
  await phone.press("Yes, it is me");
  await expect(phone.page.getByRole("alertdialog")).toHaveCount(0);
  const now = (await (
    await hers.request.post(`${phone.url}/v1/roaster/blue-door/pulse`, { headers: app, data: {} })
  ).json()) as { device: { acts: { name: string } | null } };
  expect(now.device.acts?.name).toBe("Ana");
  await hers.close();
});

test("a notice opens its page, and a button under it does what it says", {
  annotation: only("The button under a notice hands over without the page."),
  tag: ["@s127"],
}, async ({ phone, given }) => {
  const { number } = await given.order({ ...DANA, lines: [{ coffee: GUJI }] });
  await given.until(number, "ready");
  await workAs(phone, "jamie");
  await expect(phone.page.getByRole("tab", { name: /^Today/ })).toBeVisible();
  const tap = (button: string | null) =>
    phone.page.evaluate(
      ([opens, orders, button]) =>
        (globalThis as unknown as { tapNotice(t: object): void }).tapNotice({
          id: `1:${button}`,
          opens,
          kind: "here",
          button,
          title: "Dana K. is at the counter",
          body: "",
          data: { arrival: "", orders },
        }),
      [`/roaster/blue-door/orders/${number}`, number, button] as const,
    );
  await tap(null);
  await expect(phone.page.getByRole("button", { name: "Hand over" }).first()).toBeVisible();
  await tap("hand_over");
  await expect(phone.text("Dana has the coffee.")).toBeVisible();
});

test("a shop wants the code each time: “Hand over” under a notice asks for it, too", {
  annotation: only("The button under a notice does not go around the code."),
  tag: ["@s115", "@s127"],
}, async ({ phone, given, browser }) => {
  const { number } = await given.order({ ...DANA, lines: [{ coffee: GUJI }] });
  await given.until(number, "ready");
  await given.ask("change", {
    table: "roastery",
    where: { slug: "blue-door" },
    set: { pickup_proof: "code" },
  });
  await workAs(phone, "jamie");
  await expect(phone.page.getByRole("tab", { name: /^Today/ })).toBeVisible();
  await phone.page.evaluate(
    ([opens, orders]) =>
      (globalThis as unknown as { tapNotice(t: object): void }).tapNotice({
        id: "1:hand_over",
        opens,
        kind: "here",
        button: "hand_over",
        title: "Dana K. is at the counter",
        body: "",
        data: { arrival: "", orders },
      }),
    [`/roaster/blue-door/orders/${number}`, number] as const,
  );
  await expect(phone.button("Ask for the code")).toBeVisible();
  const { state } = await byAnother<{ state: { is: string } }>(
    phone,
    browser,
    given,
    TEAM.mia,
    `GET /roaster/blue-door/orders/${number}`,
  );
  expect(state.is).toBe("ready");
});
