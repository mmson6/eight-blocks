import type { ClaimOnPage } from "@eightblocks/adapters";
import type { App } from "@eightblocks/backend";
import {
  askToOpen,
  type Claim,
  type ClaimSeen,
  callForClaim,
  claimForPerson,
  done,
  findRoastery,
  getAgreement,
  getBank,
  getClaim,
  getSetup,
  lookAtFees,
  lookForWord,
  openBankForm,
  saveBusiness,
  sendClaimCode,
  sendClaimPaper,
  sendLicense,
  sendShopPaper,
  signAgreement,
  startClaim,
  suggestRoastery,
  typeClaimCode,
} from "@eightblocks/contracts";
import {
  type Claimant,
  cents,
  FIRST_OF_BROUGHT_BPS,
  monthHere,
  plainDate,
  Refused,
  type ClaimSeen as Seen,
} from "@eightblocks/core";
import * as w from "@eightblocks/words";
import type { Entered } from "../door";
import type { Open } from "../open";
import { iso, isoOrNull } from "../views";
import { fileIn } from "./shelf";
import { atWork } from "./work";

// From a page to a shop (Web group 6). Addresses and phone numbers leave this file only with most of them hidden.

const claimant = ({ me }: Pick<Entered, "me">): Claimant => {
  if (!me) throw new Refused("sign_in");
  return { userId: me.userId, email: me.email };
};
const seenView = (s: Seen): ClaimSeen => ({ id: s.id, step: s.step, shop: s.shopSlug });

const claimView = (m: ClaimOnPage): Claim => ({
  id: m.claim.id,
  step: m.step,
  says: m.claim.says,
  method: m.claim.method,
  startedAt: iso(m.claim.createdAt),
  proofHeldAt: isoOrNull(m.claim.proofHeldAt),
  codeUntil: isoOrNull(m.claim.codeUntil),
  callAt: isoOrNull(m.callAt),
  word: m.claim.word,
  checkedBy: isoOrNull(m.checkedBy),
  answerBy: isoOrNull(m.answerBy),
  needsLicense: m.step === "person_checks" && m.claim.asked !== null && m.claim.method !== "license",
  note: m.note,
});

export function joiningRoutes(open: Open, app: App) {
  const { joining } = app.pages;

  open(lookAtFees, async ({ query }) => {
    const { market, price, orders, own } = query;
    const f = await joining.fees(market);
    const m = monthHere({ price: cents(price), orders, ownBps: own * 100 }, f.rates, f.card);
    return {
      card: { bps: f.card.rateBps, fixedCents: f.card.fixed },
      rates: { ownBps: f.rates.own, firstBps: f.rates.first, repeatBps: f.rates.repeat },
      partner: f.partner,
      bag: { ownCents: m.each.own.kept, repeatCents: m.each.repeat.kept, firstCents: m.each.first.kept },
      month: {
        ...m.orders,
        salesCents: m.sales,
        commissionCents: m.commission,
        commissionBps: m.commissionBps,
        toBankCents: m.toBank,
      },
      firstOfTen: FIRST_OF_BROUGHT_BPS / 1000,
    };
  });
  open(findRoastery, async ({ query }) => ({ found: await joining.find(query.q) }));
  open(getClaim, async ({ me, params }) => {
    const c = await joining.claim(me?.userId ?? null, params.listing);
    const { contact } = c;
    return {
      listing: c.listing,
      owner: c.hasOwner ? { since: c.ownerSince ?? plainDate(iso(app.clock.now()).slice(0, 10)) } : null,
      ways: {
        email: contact.email && w.hiddenEmail(contact.email),
        phone: contact.phone && app.phone.ready ? w.hiddenPhone(contact.phone) : null,
        website: contact.website?.replace(/^https?:\/\//, "").replace(/\/$/, "") ?? null,
        instagram: contact.instagram,
        opensAt: isoOrNull(c.opensAt),
      },
      mine: c.mine && claimView(c.mine),
      shop: c.shop,
      visits: c.visits.map(iso),
      protectedDays: c.protectedDays,
      ownerDays: c.ownerDays,
      timeZone: c.timeZone,
      now: iso(app.clock.now()),
    };
  });
  open(startClaim, async (call) => {
    const { listing, name, says } = call.body;
    return seenView(await app.startClaim(claimant(call), { listingSlug: listing, name, says }));
  });
  open(sendClaimCode, async (call) => {
    await app.claimByEmail(claimant(call), call.params.id);
    return done;
  });
  open(callForClaim, async (call) => {
    await app.claimByPhone(claimant(call), call.params.id, call.body.at ? new Date(call.body.at) : null);
    return done;
  });
  open(typeClaimCode, async (call) =>
    seenView(await app.typeClaimCode(claimant(call), call.params.id, call.body.code)),
  );
  open(lookForWord, async (call) => seenView(await app.lookForWord(claimant(call), call.params.id)));
  open(claimForPerson, async (call) => {
    const { body } = call;
    const how =
      body.method === "license"
        ? ({ method: "license", uploadId: body.upload, number: body.number } as const)
        : body.method === "in_person"
          ? ({ method: "in_person", callAt: body.at ? new Date(body.at) : null } as const)
          : ({ method: "instagram" } as const);
    return seenView(await app.claimForPerson(claimant(call), call.params.id, how));
  });
  open(sendClaimPaper, async (call) => {
    const { id } = await app.sendPaper(call.who, "license", fileIn(call.request.body, "photo"));
    return { id };
  });
  open(suggestRoastery, async ({ body }) => {
    await app.suggestRoastery({ ...body, web: body.web || null });
    return done;
  });

  // Getting ready
  open(getSetup, async (call) => {
    const s = await joining.setup(atWork(call).at);
    const { setup } = s;
    return {
      business: {
        legalName: setup.legalName,
        address: setup.legalAddress,
        taxAccount: setup.taxAccount,
        region: setup.region,
        needsTaxAccount: setup.market.taxFiledBy === "roastery",
        phone: setup.phone,
      },
      papers: await Promise.all(
        s.papers.map(async ({ fileKey, ...p }) => ({
          ...p,
          url: await app.files.link(fileKey),
          isPdf: fileKey.endsWith(".pdf"),
        })),
      ),
      coffees: s.coffees,
      roastDays: s.rhythms.map((r) => ({ weekday: r.weekday, closes: { ...r.closes } })),
      place: { pickup: setup.pickup, ships: setup.ships, hours: s.hours },
      page: { photos: s.photos, story: s.story },
      agreement: s.signed && { signedOn: s.signed.on, by: s.signed.by },
      bank: {
        ready: setup.bank.canBePaid,
        started: setup.bank.accountId !== null,
        last4: null,
        days: setup.market.bankDays,
      },
      left: s.left,
      missing: s.missing,
      opening: s.opening && {
        ...s.opening,
        sentAt: iso(s.opening.sentAt),
        lookedBy: iso(s.opening.lookedBy),
      },
      daysToChoose: s.daysToChoose,
      typedBy: s.typedBy,
      asked: s.asked,
      firstRoast: s.firstRoast && { on: s.firstRoast.on, orderBy: iso(s.firstRoast.orderBy) },
      roasts: s.roasts.map((r) => ({ on: r.on, orderBy: iso(r.orderBy) })),
    };
  });
  open(saveBusiness, async (call) => {
    const { legalName, address, taxAccount } = call.body;
    await app.saveBusiness(atWork(call).member, {
      ...(legalName === undefined ? {} : { legalName }),
      ...(address === undefined ? {} : { legalAddress: address }),
      ...(taxAccount === undefined ? {} : { taxAccount: taxAccount || null }),
    });
    return done;
  });
  open(sendShopPaper, async (call) => {
    const { at } = atWork(call);
    const { id } = await app.sendPaper(call.who, "license", fileIn(call.request.body, "photo"), at.shopId);
    return { id };
  });
  open(sendLicense, async (call) => {
    const { kind, number, upload, until } = call.body;
    await app.sendLicense(atWork(call).member, {
      kind,
      number,
      uploadId: upload,
      validUntil: until ? plainDate(until) : null,
    });
    return done;
  });

  open(getAgreement, async (call) => {
    const a = await joining.agreement(atWork(call).at);
    const inBps = (r: typeof a.rates) => ({ firstBps: r.first, repeatBps: r.repeat, ownBps: r.own });
    return {
      version: a.version,
      startsOn: a.startsOn,
      changes: [...a.changes],
      url: await app.files.link(a.fileKey),
      legalName: a.legalName,
      missing: [...a.missing],
      offer: {
        plan: a.offer.planCode,
        ownBps: a.rates.own,
        firstBps: a.rates.first,
        repeatBps: a.rates.repeat,
        months: a.offer.months,
        until: a.offer.until,
        laterFirstBps: a.laterFirst,
        partnerPlaces: a.partnerPlaces,
      },
      fees: a.fees && {
        now: inBps(a.fees.now),
        next: a.fees.next && { on: a.fees.next.on, ...inBps(a.fees.next.rates) },
      },
      reportDays: a.reportDays,
      disagreeDays: a.disagreeDays,
      signed: a.signed,
    };
  });
  open(signAgreement, async (call) => {
    const { version, plan, name, title } = call.body;
    await app.signAgreement(atWork(call).member, { version, planCode: plan, name, title });
    return done;
  });

  open(getBank, async (call) => {
    const b = await joining.bank(atWork(call).at);
    return {
      ready: b.ready,
      isDisputed: b.isDisputed,
      last4: b.last4,
      waitingCents: b.waiting,
      next: b.next,
      days: b.days,
      pausesOn: b.pausesOn,
      browserKey: app.payments.browserKey,
      scriptUrl: app.payouts.formScriptUrl,
    };
  });
  open(openBankForm, async (call) => app.openBankForm(atWork(call).member));
  open(askToOpen, async (call) => {
    const { opensAt } = await app.askToOpen(atWork(call).member, plainDate(call.body.on));
    return { opensAt: iso(opensAt) };
  });
}
