import type { Geocoder } from "../../ports/geocoder";
import { orWithout } from "../../ports/helper-silent";
import type { Secrets } from "../../ports/secrets";
import type { ShippingLabels } from "../../ports/shipping-labels";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { type GoodStart, goodStart } from "../../wholesale/bags";
import { refuseUnclear } from "../orders/customer";
import type { Tx } from "../tx";
import { type CompanyTyped, typedCompany } from "./accounts";
import type { Company, CompanyAddress, CompanyInvite } from "./book";
import { accountAt } from "./orders";
import { companyOf, shipToOf, suppliersOf } from "./sheet";
import { tellCompany } from "./steps";

// A business and the people who order for it (Web 13.9).

export interface CompanyDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Pick<Secrets, "sign" | "readSigned">;
  readonly geocoder: Geocoder;
  readonly labels: Pick<ShippingLabels, "checkAddress">;
}

/** One person orders for so many businesses at most. */
const MOST_COMPANIES = 10;
const MOST_PEOPLE = 20;

/** The word in the link of an invitation. */
export const companyInviteWord = (inviteId: string): string => `company:${inviteId}`;

export interface CompanyWish extends CompanyTyped {
  /** They have read what the mail says about the address. */
  readonly overruled: boolean;
}

const same = (a: CompanyAddress, b: CompanyAddress): boolean =>
  a.street === b.street && a.city === b.city && a.region === b.region && a.postalCode === b.postalCode;

export function makeCompanies({ unit, clock, secrets, geocoder, labels }: CompanyDeps) {
  /** The house itself, or the middle of its ZIP code when nobody knows the house. */
  async function placeOf(a: CompanyAddress): Promise<Company["at"]> {
    const found = await orWithout(
      () => geocoder.find(`${a.street}, ${a.city}, ${a.region} ${a.postalCode}`),
      null,
    );
    return found ?? unit.look(SYSTEM, (tx) => tx.wholesale.placeOf(a.postalCode));
  }
  const checked = (wish: CompanyWish) =>
    refuseUnclear(labels, { recipient: wish.name, ...wish.address, overruled: wish.overruled });

  const invitation = async (tx: Tx, token: string): Promise<{ invite: CompanyInvite; company: Company }> => {
    const [what, id] = (secrets.readSigned(token) ?? "").split(":");
    const invite = what === "company" && id ? await tx.wholesale.invitation(id) : null;
    const company = invite && (await tx.wholesale.company({ id: invite.companyId }));
    if (!invite || !company) throw new NotFound("invitation");
    return { invite, company };
  };

  return {
    mine: (userId: string): Promise<Company[]> => unit.look(SYSTEM, (tx) => tx.wholesale.companiesOf(userId)),

    /** "A good start for 12 people", with what is near by (Web 13.9). For everybody. */
    start: (
      market: string,
      drinkers: number,
      postalCode: string | null,
    ): Promise<{
      readonly start: GoodStart;
      readonly from: Cents | null;
      readonly roasters: number;
      /** What this state calls the paper of whoever sells the coffee on. */
      readonly resale: { readonly region: string; readonly form: string } | null;
    }> =>
      unit.look(SYSTEM, async (tx) => {
        const city = await tx.wholesale.marketOf(market);
        if (!city) throw new NotFound("city");
        const { timeZone } = await tx.wholesale.settings(city.id);
        const form = city.region
          ? await tx.wholesale.resaleForm(city.region, localTime(clock.now(), timeZone).day)
          : null;
        const at = postalCode ? await tx.wholesale.placeOf(postalCode) : null;
        const nobody = {
          id: "00000000-0000-0000-0000-000000000000",
          marketId: city.id,
          address: { street: "", unit: null, city: "", region: "", postalCode: postalCode ?? "" },
          sellsItOn: false,
          at,
        } as unknown as Company;
        const able = (await suppliersOf(tx, nobody)).filter(
          (s) => s.list.length > 0 && (s.way !== null || at === null),
        );
        const prices = able.flatMap((s) => s.list.map((c) => c.price));
        return {
          start: goodStart(drinkers),
          from: prices.length > 0 ? cents(Math.min(...prices)) : null,
          roasters: able.length,
          resale: city.region && form ? { region: city.region, form } : null,
        };
      }),

    /** "Open the account." `broughtBy`: the shop whose own link they came through. It pays nothing for them. */
    async open(
      userId: string,
      wish: CompanyWish & { readonly market: string; readonly broughtBy: string | null },
    ): Promise<{ readonly slug: string }> {
      const typed = typedCompany(wish);
      await checked(wish);
      const at = await placeOf(typed.address);
      return unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const city = await tx.wholesale.marketOf(wish.market);
        if (!city) throw new NotFound("city");
        if (!city.shipsTo.includes(typed.address.region.toUpperCase()))
          throw new Refused("does_not_ship_there", { shipsTo: city.shipsTo });
        if ((await tx.wholesale.companiesOf(userId)).length >= MOST_COMPANIES)
          throw new Refused("too_often", { why: "companies" });
        const company = await tx.wholesale.addCompany({ ...typed, marketId: city.id, at }, now);
        await tx.wholesale.addPerson(company.id, userId, now);
        const broughtBy = wish.broughtBy && (await tx.wholesale.shopOf(wish.broughtBy));
        if (broughtBy) {
          const [supplier] = await suppliersOf(tx, company, broughtBy);
          if (supplier) {
            const account = await accountAt(tx, company, supplier, { now, broughtBy: "roastery" });
            await tx.outbox.add({
              kind: "email",
              email: "wholesale_asked",
              about: { accountId: account.id },
            });
          }
        }
        return { slug: company.slug };
      });
    },

    /** Business details. An order that can still be changed goes to the new address. */
    async change(userId: string, slug: string, wish: CompanyWish): Promise<void> {
      const typed = typedCompany(wish);
      const before = await unit.look(SYSTEM, (tx) => companyOf(tx, userId, slug));
      const moved = !same(before.address, typed.address);
      if (moved) await checked(wish);
      const at = moved ? await placeOf(typed.address) : before.at;
      await unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const company = await companyOf(tx, userId, slug);
        await tx.wholesale.saveCompany(company.id, { ...typed, at });
        const shipTo = shipToOf({ ...company, ...typed });
        for (const order of await tx.wholesale.orders({
          companyId: company.id,
          statuses: ["asked", "placed"],
        })) {
          if (order.openUntil === null || now < order.openUntil)
            await tx.wholesale.saveOrder(order.id, { shipTo });
        }
      });
    },

    /** The paper with which the state believes that they sell the coffee on. Each of their roasters looks at it. */
    sendCertificate: (userId: string, slug: string, fileId: string): Promise<void> =>
      // As this person: a file belongs to whoever sent it.
      unit.run({ kind: "user", userId }, async (tx) => {
        const now = clock.now();
        const company = await companyOf(tx, userId, slug);
        const [key] = await tx.uploads.use([fileId], "certificate", now);
        if (!key) throw new Refused("invalid_request", { field: "file" });
        const old = company.certificate?.key;
        await tx.wholesale.saveCompany(company.id, { certificate: { key, sentAt: now }, sellsItOn: true });
        const accounts = await tx.wholesale.accounts({ companyId: company.id });
        for (const a of accounts.filter((x) => x.status === "open" || x.status === "asked")) {
          await tx.outbox.add({
            kind: "email",
            email: "wholesale_certificate",
            about: { accountId: a.id, at: now.toISOString() },
          });
        }
        // A roaster that has looked at the old one keeps it: it is its proof.
        if (old && !accounts.some((a) => a.certificateKey === old))
          await tx.outbox.add({ kind: "remove_files", about: { keys: old } });
      }),

    // ---- people -----------------------------------------------------------------------------------

    invite: (userId: string, slug: string, email: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const company = await companyOf(tx, userId, slug);
        const to = email.trim().toLowerCase();
        const people = await tx.wholesale.people(company.id);
        if (people.some((p) => p.email.toLowerCase() === to)) return;
        const asked = await tx.wholesale.invitations(company.id);
        if (people.length + asked.length >= MOST_PEOPLE) throw new Refused("too_often", { why: "people" });
        const inviteId = await tx.wholesale.invite({
          companyId: company.id,
          email: to,
          fromShop: null,
          invitedBy: userId,
          at: clock.now(),
        });
        await tellCompany(tx, "business_invite", { inviteId });
      }),
    dropInvite: (userId: string, slug: string, id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const company = await companyOf(tx, userId, slug);
        const found = (await tx.wholesale.invitations(company.id)).find((i) => i.id === id);
        if (!found) throw new NotFound("invitation");
        await tx.wholesale.dropInvite(id);
      }),
    /** Somebody always has to be left. */
    remove: (userId: string, slug: string, who: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const company = await companyOf(tx, userId, slug);
        const people = await tx.wholesale.people(company.id);
        if (!people.some((p) => p.userId === who)) throw new NotFound("person");
        if (people.length < 2) throw new Refused("not_yours", { why: "last_one" });
        await tx.wholesale.removePerson(company.id, who);
      }),

    lookAtInvite: (token: string) =>
      unit.look(SYSTEM, async (tx) => {
        const { invite, company } = await invitation(tx, token);
        const shop = invite.fromShop ? (await tx.shopping.shops([invite.fromShop]))[0] : null;
        const by = shop
          ? null
          : (await tx.wholesale.people(company.id)).find((p) => p.userId === invite.invitedBy);
        return {
          company: { slug: company.slug, name: company.name },
          email: invite.email,
          shop: shop?.name ?? null,
          person: by?.name ?? null,
          state: invite.acceptedAt ? ("accepted" as const) : ("open" as const),
        };
      }),
    /**
     * Whoever holds the link in the email and is signed in. The first one who does it gets in, and the link is used up. A café that
     * two roasters have typed in is one business: `into` is the one that this person orders for already.
     */
    accept: (userId: string, token: string, into: string | null): Promise<{ readonly slug: string }> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const { invite, company } = await invitation(tx, token);
        const people = await tx.wholesale.people(company.id);
        if (!people.some((p) => p.userId === userId)) {
          if (invite.acceptedAt) throw new Refused("code_ended");
          if (into !== null) {
            const theirs = await companyOf(tx, userId, into);
            // Only one that a roaster typed in, and in which nobody is.
            if (!invite.fromShop || people.length > 0 || theirs.marketId !== company.marketId)
              throw new Refused("not_yours", { why: "another_business" });
            const known = await tx.wholesale.accounts({ companyId: theirs.id });
            const here = await tx.wholesale.accounts({ companyId: company.id });
            if (here.some((a) => known.some((k) => k.shopId === a.shopId)))
              throw new Refused("not_yours", { why: "has_account" });
            await tx.wholesale.acceptInvite(invite.id, now);
            await tx.wholesale.join(company.id, theirs.id);
            return { slug: theirs.slug };
          }
          await tx.wholesale.addPerson(company.id, userId, now);
          await tx.wholesale.acceptInvite(invite.id, now);
        }
        return { slug: company.slug };
      }),
  };
}
export type Companies = ReturnType<typeof makeCompanies>;
