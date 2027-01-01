import type { SignedIn } from "@eightblocks/adapters";
import { type App, REFUSED_CARDS } from "@eightblocks/backend";
import {
  done,
  getCheckout,
  lookAtBag,
  notMyOrder,
  openReceipt,
  pay,
  paymentSettings,
  receiptAgain,
  startCheckout,
} from "@eightblocks/contracts";
import { paths } from "@eightblocks/contracts/paths";
import {
  type CameFrom,
  type CheckoutWish,
  mayCorrectEmail,
  type Person,
  plainDate,
  Refused,
} from "@eightblocks/core";
import * as w from "@eightblocks/words";
import type { FastifyReply, FastifyRequest } from "fastify";
import { addressOf } from "../address";
import { GUEST_COOKIE, guestCheckouts } from "../door";
import type { Open } from "../open";
import { bagView, isoOrNull, shopBrief } from "../views";

export const FROM_COOKIE = "eb_from";
export const INVITE_COOKIE = "eb_hi";
/** So many payments a browser remembers without an account. For an older one there is the link in the receipt. */
const MOST_KEPT = 16;
const DAY = 86_400;

export const personOf = (me: SignedIn | null, typed?: string | null): Person => ({
  userId: me?.userId ?? null,
  email: me?.email ?? typed?.toLowerCase() ?? null,
});

/** Shops whose own code or link was opened in this browser. Signed, so nobody can write it by hand. */
export function cameFrom(request: FastifyRequest): CameFrom {
  const raw = request.cookies[FROM_COOKIE];
  const read = raw ? request.unsignCookie(raw) : null;
  if (!read?.valid || !read.value) return {};
  const from: Record<string, "roastery_qr" | "roastery_link"> = {};
  for (const part of read.value.split(".")) {
    const [how, id] = [part.charAt(0), part.slice(1)];
    if (id) from[id] = how === "q" ? "roastery_qr" : "roastery_link";
  }
  return from;
}

/** The friend whose link was opened in this browser (Web 12.10). Signed as well. */
export function invitedBy(request: FastifyRequest): string | null {
  const raw = request.cookies[INVITE_COOKIE];
  const read = raw ? request.unsignCookie(raw) : null;
  return read?.valid ? read.value : null;
}

export function setOurCookie(app: App, reply: FastifyReply, name: string, value: string, days: number) {
  reply.setCookie(name, value, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: app.config.webUrl.startsWith("https:"),
    signed: true,
    maxAge: days * DAY,
  });
}

const wishes = (
  lines: readonly {
    variantId: string;
    grind: string;
    quantity: number;
    from: "shelf" | "roast";
    saw: { priceCents: number; day: string | null } | null;
    notBefore?: string | null | undefined;
  }[],
): CheckoutWish["lines"] =>
  lines.map(({ notBefore, ...l }) => ({
    ...l,
    ...(notBefore ? { notBefore: plainDate(notBefore) } : {}),
    saw: l.saw && { priceCents: l.saw.priceCents, day: l.saw.day === null ? null : plainDate(l.saw.day) },
  }));

export function buyingRoutes(open: Open, app: App) {
  open(lookAtBag, async ({ body, me, request }) => {
    const bag = await app.lookAtBag({
      person: personOf(me, body.email),
      cameFrom: cameFrom(request),
      lines: wishes(body.lines),
      shops: body.shops,
      usePoints: body.usePoints,
    });
    return bagView(app, bag);
  });

  open(paymentSettings, async () => ({
    browserKey: app.payments.browserKey,
    scriptUrl: app.payments.scriptUrl,
  }));

  open(startCheckout, async ({ body, me, request, reply }) => {
    const mine = guestCheckouts(request);
    const { checkoutId, bag, replaced } = await app.startCheckout({
      person: personOf(me, body.email),
      cameFrom: cameFrom(request),
      lines: wishes(body.lines),
      shops: body.shops,
      name: body.name,
      address: body.address,
      usePoints: body.usePoints,
      everyWeeks: body.everyWeeks ?? null,
      invitedBy: invitedBy(request),
      gift: body.gift ? { to: body.gift.to, note: body.gift.note, ask: body.gift.askEmail } : null,
      insteadOf: body.insteadOf && mine.includes(body.insteadOf) ? body.insteadOf : null,
    });
    // This browser may see and pay this checkout, also without an account. The one that it replaces is over, and each change on the
    // page begins a new one: they would push out what was paid last week.
    const others = replaced ? mine.filter((id) => id !== body.insteadOf) : mine;
    setOurCookie(app, reply, GUEST_COOKIE, [checkoutId, ...others].slice(0, MOST_KEPT).join("."), 30);
    return { checkoutId, bag: bagView(app, bag) };
  });

  open(receiptAgain, async ({ params, body }) => {
    await app.receiptAgain(params.id, body.email ?? null);
    return done;
  });
  open(openReceipt, async ({ params, request, reply }) => {
    const opened = await app.openReceipt(params.token);
    const others = guestCheckouts(request).filter((id) => id !== opened.checkoutId);
    setOurCookie(app, reply, GUEST_COOKIE, [opened.checkoutId, ...others].slice(0, MOST_KEPT).join("."), 30);
    return { checkoutId: opened.checkoutId, numbers: [...opened.numbers] };
  });
  open(notMyOrder, async ({ params }) => {
    await app.notMyOrder(params.token);
    return done;
  });

  open(pay, async ({ params, body, request }) => {
    const from = addressOf(app.config, request);
    if (app.config.callLimits && (await app.limits.isFull("refused_card", from, REFUSED_CARDS)))
      throw new Refused("too_often");
    const answer = await app.pay({
      checkoutId: params.id,
      cardToken: body.cardToken,
      total: body.totalCents,
      returnUrl: `${app.config.webUrl}${paths.paid(params.id)}`,
    });
    if (answer.status === "changed") return { ...answer, bag: bagView(app, answer.bag) };
    if (answer.status === "declined") {
      await app.limits.allows("refused_card", from, REFUSED_CARDS);
      return {
        ...answer,
        because: answer.because as "not_enough" | "ran_out" | "wrong_numbers" | "ask_the_bank",
      };
    }
    return answer;
  });

  open(getCheckout, async ({ params, who, me }) => {
    const c = await app.pages.checkout(who, params.id);
    return {
      id: c.id,
      number: c.number,
      state: c.state,
      today: c.today,
      firstName: w.firstName(c.name),
      email: c.email,
      mayCorrectEmail: mayCorrectEmail(c.paidAt, c.userId === null, app.clock.now()),
      hasAccount: me !== null,
      totalCents: c.totalCents,
      regular: c.regular,
      gift: c.gift,
      friend: c.friend && { from: w.firstName(c.friend.name), points: c.friend.points },
      orders: c.orders.map((o) => ({
        ...o,
        shop: shopBrief(o.shop, app.clock.now()),
        pickupFrom: isoOrNull(o.pickupFrom),
        photo: o.photo && { url: `${app.config.filesUrl}/${o.photo.key}`, alt: o.photo.alt },
        look: { color: o.look.color, bag: o.look.cut && `${app.config.filesUrl}/${o.look.cut}` },
        coffees: [...o.coffees],
      })),
    };
  });
}
