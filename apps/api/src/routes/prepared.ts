import type { TypedIn } from "@eightblocks/adapters";
import type { App } from "@eightblocks/backend";
import {
  done,
  forgetPreparedShop,
  getPreparedShop,
  getTypedShop,
  keepOnlyPage,
  letTypedShopGo,
  lookAtPrepared,
  markPreparedLine,
  prepareShop,
  refusePreparedShop,
  savePreparedShop,
  sendPreparedShop,
  signAndOpen,
  takePreparedShop,
} from "@eightblocks/contracts";
import { type PlainDate, Refused } from "@eightblocks/core";
import type { Open } from "../open";
import { iso } from "../views";
import { oneOfUs } from "./ours-day";
import { atWork } from "./work";

/** Shops that we type in after a visit: we (Web 10.23), whoever has the button, and its owner (6.20). */
export function preparedRoutes(open: Open, app: App) {
  const pages = app.pages.prepared;
  const desk = app.preparedShops;
  const typed = async ({ agreement, fees, firstRoasts, ...t }: TypedIn) => ({
    ...t,
    agreement: {
      version: agreement.version,
      startsOn: agreement.startsOn,
      url: await app.files.link(agreement.fileKey),
    },
    fees: {
      plan: fees.planCode,
      own: fees.own,
      first: fees.first,
      repeat: fees.repeat,
      laterFirst: fees.laterFirst,
      months: fees.months,
    },
    firstRoasts: firstRoasts.map((r) => ({ on: r.on, orderBy: iso(r.orderBy) })),
  });

  // ---- We ----
  open(prepareShop, (call) => desk.begin(oneOfUs(call), call.body.listing, call.body.visitedOn as PlainDate));
  open(getPreparedShop, async ({ params }) => typed(await pages.forUs(params.slug)));
  open(savePreparedShop, async ({ params, body }) => {
    await desk.save(params.slug, body);
    return done;
  });
  open(sendPreparedShop, async (call) => {
    await desk.send(oneOfUs(call), call.params.slug, { ...call.body, message: call.body.message || null });
    return done;
  });
  open(forgetPreparedShop, async (call) => {
    await desk.forget(oneOfUs(call), call.params.slug, call.body.because);
    return done;
  });

  // ---- Whoever has the button ----
  open(lookAtPrepared, async ({ params }) => {
    const t = await pages.byLink(params.link);
    const { state, slug, name, by } = t;
    // After the first press an old link tells nobody what stands there.
    if (state !== "open") return { state, slug, name, by };
    return { ...(await typed(t)), state, to: t.to ?? "", hasAccount: t.hasAccount };
  });
  open(takePreparedShop, async ({ me, params }) => {
    if (!me) throw new Refused("sign_in");
    return desk.take({ userId: me.userId, email: me.email }, params.link);
  });
  open(refusePreparedShop, async ({ params }) => {
    await desk.refuse(params.link);
    return done;
  });

  // ---- Its owner ----
  open(getTypedShop, async (call) => typed(await pages.forOwner(atWork(call).at)));
  open(markPreparedLine, async (call) => {
    await desk.mark(atWork(call).member, call.params.line);
    return done;
  });
  open(keepOnlyPage, async (call) => {
    await desk.keepPage(atWork(call).member);
    return done;
  });
  open(letTypedShopGo, async (call) => {
    await desk.letGo(atWork(call).member);
    return done;
  });
  open(signAndOpen, async (call) => {
    const { version, plan, name, title, on } = call.body;
    const { opensAt } = await desk.signAndOpen(atWork(call).member, {
      version,
      planCode: plan,
      name,
      title,
      on: on as PlainDate,
    });
    return { opensAt: iso(opensAt) };
  });
}
