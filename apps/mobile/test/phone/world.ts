import type { paths as Paths } from "../../src/paths";

/** What a test asks of the pretend world (apps/stage/src/given.ts), and what Dana Kim has there. */
const SITE = globalThis.OUR_CONFIG.extra.site;
const EMAIL = "dana@example.com";
const GUJI = ["blue-door", "ethiopia-guji-hambela"] as const;
const guji = GUJI.join("/");

async function post<T>(address: string, body: object = {}, cookie?: string): Promise<T> {
  const answer = await lineOut(`${SITE}${address}`, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
  });
  if (!answer.ok) throw new Error(`${address} says ${await answer.text()}`);
  return (await answer.json()) as T;
}
const given = <T = unknown>(what: string, body?: object) => post<T>(`/test/given/${what}`, body);

interface Order {
  readonly number: string;
  readonly checkoutId: string;
  readonly regular: string | null;
}

/** Somebody with an account, two bags at home, one that is ready, one that is on its way, and a regular order. One bag was not theirs to like, and the roast of the other was stopped. */
export async function openWorld() {
  await lineOut(`${SITE}/test/reset`, { method: "POST" });
  const { cookies } = await given<{ cookies: { name: string; value: string }[] }>("signedIn", {
    email: EMAIL,
    name: "Dana Kim",
  });
  const cookie = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  const ask = async <T>(address: string): Promise<T> =>
    (await lineOut(`${SITE}/v1/shop${address}`, { headers: { cookie } })).json() as Promise<T>;
  const order = (coffee: string, more: object = {}) =>
    given<Order>("order", { email: EMAIL, lines: [{ coffee }], ...more });

  const home = await order("blue-door/honduras-marcala");
  await given("until", { number: home.number, status: "handed_over" });
  const old = await order("north-branch/guatemala-huehuetenango");
  await given("until", { number: old.number, status: "handed_over" });
  const { reportId } = await given<{ reportId: string }>("report", {
    number: old.number,
    kind: "not_my_taste",
    wants: "refund",
    answers: { off: "too_sour", tip: "tried" },
  });
  const ready = await order(guji);
  await given("until", { number: ready.number, status: "ready" });
  const regular = await order("cedar-and-sons/colombia-pink-bourbon", {
    everyWeeks: 2,
    ship: ["cedar-and-sons"],
  });
  const next = await order("north-branch/kenya-nyeri-aa");
  await given("stopBatch", {
    shop: "blue-door",
    coffee: "honduras-marcala",
    roastedOn: "2027-04-13",
    kind: "quality",
    message: "The bags did not close.",
  });
  await post("/v1/shop/talk", { body: "Do you roast on Sundays?" }, cookie);
  const { stops } = await ask<{ stops: readonly { id: string }[] }>(`/orders/${home.number}`);
  const { talks } = await ask<{ talks: readonly { id: string }[] }>("/me/talks");
  const { bags } = await ask<{ bags: readonly { id: string }[] }>("/me/shelf");
  const { invite } = await ask<{ invite: { url: string } }>("/me/invite");
  const first = (list: readonly { id: string }[]): string => {
    if (!list[0]) throw new Error("The world has less in it than this test needs");
    return list[0].id;
  };
  const { now } = await given<{ now: string }>("clock");
  return {
    cookies,
    now,
    home,
    old,
    ready,
    regular,
    next,
    report: reportId,
    stop: first(stops),
    talk: first(talks),
    bag: first(bags),
    word: invite.url.split("/").at(-1) ?? "",
  };
}
export type World = Awaited<ReturnType<typeof openWorld>>;

/** An address for every page of the app. */
export function addressesOf(paths: typeof Paths, o: World): readonly string[] {
  const [shop, coffee] = GUJI;
  const { number } = o.home;
  return [
    // Finding
    paths.today,
    paths.shop,
    paths.orders,
    paths.shelf,
    paths.search,
    paths.coffees({ when: "ready" }),
    paths.coffee(shop, coffee),
    paths.options(shop, coffee),
    paths.roasters,
    paths.map,
    paths.roaster(shop),
    paths.about(shop),
    paths.schedule(shop),
    paths.hear(shop),
    paths.directions(shop),
    paths.concern({ shop, name: "Blue Door" }),
    paths.wrongListing(shop, "Blue Door"),
    paths.area,
    paths.cities,
    paths.tooFar,
    // First opening
    paths.hi(o.word),
    paths.welcome,
    paths.where,
    paths.typeArea,
    ...[1, 2, 3].map((step) => paths.startTaste(step)),
    paths.startMatches,
    paths.startNotices,
    paths.signin(),
    paths.signinEmail,
    paths.signinCode,
    paths.signinName,
    paths.signinKnown,
    paths.signinPasskey,
    // Buying
    paths.bag,
    paths.bagLine(0),
    paths.bagHow(shop),
    paths.checkout,
    paths.shipTo,
    paths.newAddress,
    paths.addressDoubt,
    paths.pickupName,
    paths.missed,
    paths.update,
    paths.done(o.ready.checkoutId),
    paths.done(o.regular.checkoutId),
    paths.calendar(o.ready.checkoutId),
    paths.correctEmail(o.ready.checkoutId),
    // Orders
    ...[o.ready, o.next, o.home, o.regular].map((one) => paths.order(one.number)),
    paths.counter(o.ready.number),
    paths.counterName(o.ready.number),
    paths.code(o.ready.number),
    paths.friend(o.ready.number),
    paths.askFriend(o.ready.number),
    paths.ship(o.ready.number),
    paths.tooLate(o.ready.number),
    paths.change(o.next.number),
    paths.cancel(o.next.number),
    paths.receipt(number),
    paths.talk(o.ready.number),
    paths.again(number),
    paths.kept(number),
    paths.findOrder,
    paths.openReceipt("an-old-one"),
    // Problems
    paths.problem(o.ready.number),
    ...(["wrong", "bag", "beans", "taste", "missing", "counter", "payment", "safety"] as const).map((what) =>
      paths.problemOf(number, what),
    ),
    paths.photo(number),
    paths.report(o.old.number, o.report),
    paths.lookAgain(o.old.number, o.report),
    paths.right(o.old.number, o.report),
    paths.stopped(number, o.stop),
    paths.recall(o.stop),
    // At home
    paths.shelfBag(o.bag),
    paths.finished(o.bag),
    paths.buyAgain(shop, coffee),
    paths.noteOnBag(o.bag),
    paths.tried,
    paths.scan,
    paths.scanned,
    paths.addBag,
    paths.brewNow,
    paths.brewGuides,
    paths.brewCoffee(shop, coffee),
    paths.brewing("pour_over"),
    paths.brewed,
    // Regular orders and gifts
    paths.regulars,
    paths.startRegular(shop, coffee),
    ...[paths.regular, paths.regularChange, paths.regularPause, paths.regularCard].map((to) =>
      to(o.regular.regular ?? ""),
    ),
    paths.gift(shop, coffee),
    paths.giftNote,
    // You
    paths.you,
    paths.details,
    paths.newEmail,
    paths.newEmailCode("new@example.com"),
    paths.points,
    paths.pointsHow,
    paths.following,
    paths.myTaste,
    paths.invite,
    paths.addresses,
    paths.address(),
    paths.cards,
    paths.notices,
    paths.noticeSettings,
    paths.settings,
    paths.look,
    paths.brewSettings,
    paths.signInWays,
    paths.passkeys,
    paths.privacy,
    paths.dataCopy,
    paths.leave,
    paths.leaveWhy,
    paths.left,
    paths.help,
    paths.answer(0, 0),
    paths.contact(),
    paths.thread(o.talk),
    paths.legal,
    paths.policy("terms"),
    paths.licenses(),
    paths.forRoasters,
    "/nothing/like/this",
  ].map(String);
}
