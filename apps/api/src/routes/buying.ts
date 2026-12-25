import type { SignedIn } from "@hereabouts/adapters";
import type { App } from "@hereabouts/backend";
import { getCheckout, lookAtBag, pay, paymentSettings, startCheckout } from "@hereabouts/contracts";
import { type CameFrom, type CheckoutWish, type Person, plainDate } from "@hereabouts/core";
import * as w from "@hereabouts/words";
import type { FastifyReply, FastifyRequest } from "fastify";
import { GUEST_COOKIE, guestCheckouts } from "../door";
import type { Open } from "../open";
import { bagView, isoOrNull, shopBrief } from "../views";

export const FROM_COOKIE = "hb_from";
const DAY = 86_400;

/** For half an hour, in the same browser, a guest may correct a mistyped email (Web 2.7). */
export const CORRECT_EMAIL_MINUTES = 30;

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
  }[],
): CheckoutWish["lines"] =>
  lines.map((l) => ({
    ...l,
    saw: l.saw && { priceCents: l.saw.priceCents, day: l.saw.day === null ? null : plainDate(l.saw.day) },
  }));

export function buyingRoutes(open: Open, app: App) {
  open(lookAtBag, async ({ body, me, request }) => {
    const bag = await app.lookAtBag({
      person: personOf(me, body.email),
      cameFrom: cameFrom(request),
      lines: wishes(body.lines),
      shops: body.shops,
    });
    return bagView(app, bag);
  });

  open(paymentSettings, async () => ({
    browserKey: app.payments.browserKey,
    scriptUrl: app.payments.scriptUrl,
  }));

  open(startCheckout, async ({ body, me, request, reply }) => {
    const mine = guestCheckouts(request);
    const { checkoutId, bag } = await app.startCheckout({
      person: personOf(me, body.email),
      cameFrom: cameFrom(request),
      lines: wishes(body.lines),
      shops: body.shops,
      name: body.name,
      address: body.address,
      insteadOf: body.insteadOf && mine.includes(body.insteadOf) ? body.insteadOf : null,
    });
    // This browser may see and pay this checkout, also without an account.
    setOurCookie(app, reply, GUEST_COOKIE, [checkoutId, ...mine].slice(0, 8).join("."), 30);
    return { checkoutId, bag: bagView(app, bag) };
  });

  open(pay, async ({ params, body }) => {
    const answer = await app.pay({
      checkoutId: params.id,
      cardToken: body.cardToken,
      total: body.totalCents,
      returnUrl: `${app.config.webUrl}/checkout/${params.id}/done`,
    });
    if (answer.status === "changed") return { ...answer, bag: bagView(app, answer.bag) };
    if (answer.status === "declined") {
      return {
        ...answer,
        because: answer.because as "not_enough" | "ran_out" | "wrong_numbers" | "ask_the_bank",
      };
    }
    return answer;
  });

  open(getCheckout, async ({ params, who, me }) => {
    const c = await app.pages.checkout(who, params.id);
    const recently =
      c.paidAt !== null && app.clock.now().getTime() - c.paidAt.getTime() < CORRECT_EMAIL_MINUTES * 60_000;
    return {
      id: c.id,
      number: c.number,
      status: c.status,
      today: c.today,
      firstName: w.firstName(c.name),
      email: c.email,
      mayCorrectEmail: c.userId === null && recently,
      hasAccount: me !== null,
      totalCents: c.totalCents,
      orders: c.orders.map((o) => ({
        ...o,
        shop: shopBrief(o.shop),
        pickupFrom: isoOrNull(o.pickupFrom),
        photo: o.photo && { url: `${app.config.filesUrl}/${o.photo.key}`, alt: o.photo.alt },
        coffees: [...o.coffees],
      })),
    };
  });
}
