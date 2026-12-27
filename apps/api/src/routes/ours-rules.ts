import type { App } from "@eightblocks/backend";
import {
  addAgreement,
  addFeePlan,
  changeFeePlan,
  deleteFeePlan,
  done,
  getOurDiscount,
  getOurFees,
  getOurPoints,
  sendAgreementText,
  setOurDiscount,
  setOurPoints,
  stopOurDiscount,
  takeAgreementBack,
  takeBackOurPoints,
  takeFeeBack,
  tryOrder,
} from "@eightblocks/contracts";
import { cents, localTime, OUR_TIME_ZONE, type PlainDate } from "@eightblocks/core";
import type { Open } from "../open";
import { oneOfUs } from "./ours-day";
import { fileIn } from "./shelf";

const WHO = {
  first: { acquisition: "platform", orderSeq: "first" },
  repeat: { acquisition: "platform", orderSeq: "repeat" },
  own: { acquisition: "roastery", orderSeq: "first" },
} as const;

/** The rules that we set ourselves (Web 10.13 to 10.17, 10.22). */
export function oursRuleRoutes(open: Open, app: App) {
  const pages = app.pages.oursRules;
  const fees = app.ourFees;

  // ---- 10.13 ----
  open(getOurFees, async () => {
    const [{ agreement, ...rest }, t] = await Promise.all([pages.fees(), app.pages.oursCities.terms()]);
    const terms = {
      since: t.lastBegun,
      coming: t.coming && { on: t.coming.startsOn, changes: [...t.coming.changes] },
      accounts: t.accounts,
    };
    const page = { ...rest, terms };
    if (!agreement) return { ...page, agreement };
    const { fileKey, ...signed } = agreement;
    return { ...page, agreement: { ...signed, url: await app.files.link(fileKey) } };
  });
  open(addFeePlan, (call) => fees.add(oneOfUs(call), call.body));
  open(changeFeePlan, (call) =>
    fees.change(oneOfUs(call), call.params.family, {
      ...call.body,
      from: call.body.from as PlainDate | null,
    }),
  );
  open(takeFeeBack, (call) => fees.takeBack(oneOfUs(call), call.params.family, call.body.because));
  open(deleteFeePlan, async (call) => {
    await fees.remove(oneOfUs(call), call.params.family);
    return done;
  });
  open(tryOrder, async ({ query }) => {
    const t = await fees.tryOrder({
      shopSlug: query.shop,
      who: WHO[query.who],
      price: cents(query.cents),
      on: (query.on as PlainDate | undefined) ?? localTime(app.clock.now(), OUR_TIME_ZONE).day,
    });
    return {
      plan: t.plan,
      rateBps: t.rateBps,
      commissionCents: t.commission,
      cardFeeCents: t.cardFee,
      shopGetsCents: t.kept,
      discountCents: t.discount,
      oursCents: t.ours,
    };
  });
  open(sendAgreementText, ({ request }) => fees.sendText(fileIn(request.body, "file"), crypto.randomUUID()));
  open(addAgreement, (call) =>
    fees.addAgreement(oneOfUs(call), {
      startsOn: call.body.startsOn as PlainDate,
      changes: call.body.changes,
      fileKey: call.body.key,
    }),
  );
  open(takeAgreementBack, async (call) => {
    await fees.takeAgreementBack(oneOfUs(call), call.params.version, call.body.because);
    return done;
  });

  // ---- 10.14 ----
  open(getOurDiscount, async () => {
    const { last30, ...page } = await pages.discount();
    return {
      ...page,
      last30: {
        used: last30.used,
        blocked: last30.blocked,
        costCents: last30.cost,
        commissionCents: last30.commission,
      },
    };
  });
  open(setOurDiscount, async (call) => {
    const { amountCents, from, until, ...rules } = call.body;
    await app.ourDiscount.set(oneOfUs(call), {
      ...rules,
      amount: cents(amountCents),
      from: from as PlainDate | null,
      until: until as PlainDate | null,
    });
    return done;
  });
  open(stopOurDiscount, async (call) => {
    await app.ourDiscount.stop(oneOfUs(call));
    return done;
  });
  open(getOurPoints, () => pages.points());
  open(setOurPoints, (call) =>
    app.ourPoints.setRules(oneOfUs(call), { ...call.body, from: call.body.from as PlainDate | null }),
  );
  open(takeBackOurPoints, (call) => app.ourPoints.takeBackRules(oneOfUs(call), call.body.because));
}
