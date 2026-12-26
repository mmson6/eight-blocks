import type { Secrets } from "../../ports/secrets";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import type { PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { type Claimant, takePrepared } from "../joining/claims";
import { askToOpenIn, type SignedWith, signIn } from "../joining/setup";
import { oneByOne } from "../one-by-one";
import type { Member } from "../orders/shop";
import { asPerson, throwAway } from "../shop/coffees";
import type { Tx } from "../tx";
import type { OurAct, Us } from "./log";

// We visit a roastery, type its shop in at the counter, and send its owner one button (Web 10.23, 5.56, 6.20). Everything is
// a draft on a copy of the page, so nothing of it is public before the owner says so. We never sign for anybody, and their
// bank and their numbers do not open for us (docs/OWNERS.md, "We visited").

/** So long the button in our email works. After that we delete what we typed. */
export const PREPARED_DAYS = 14;

/** What the owner looks through, line by line. */
export const PREPARED_LINES = ["page", "coffees", "roast_days", "ways", "license", "fees"] as const;
export type PreparedLine = (typeof PREPARED_LINES)[number];

export interface PreparedRecord {
  readonly shopId: string;
  readonly slug: string;
  readonly name: string;
  readonly timeZone: string;
  /** The page that it will be. */
  readonly listingId: string;
  /** Who of us was there. */
  readonly by: string;
  readonly visitedOn: PlainDate;
  readonly to: string | null;
  readonly personName: string | null;
  readonly message: string | null;
  readonly sentAt: Date | null;
  /** Its owner pressed the button. From then on it is closed for us. */
  readonly openedAt: Date | null;
  /** They said "keep it", or signed, and the page is public. */
  readonly finishedAt: Date | null;
}

export interface PreparedAddress {
  readonly to: string | null;
  readonly personName: string | null;
  readonly message: string | null;
}

export interface PreparedShops {
  /** Locks it. null: nobody typed this shop in, or it is deleted. */
  get(shopId: string): Promise<PreparedRecord | null>;
  /** The one that is still open for this page. */
  ofPage(listingId: string): Promise<PreparedRecord | null>;
  /** A shop without an owner, on a copy of the page. */
  begin(o: {
    readonly listingId: string;
    readonly by: string;
    readonly visitedOn: PlainDate;
    readonly at: Date;
  }): Promise<{ readonly slug: string }>;
  address(shopId: string, o: PreparedAddress): Promise<void>;
  /** Counts it, and says how often that was. */
  sent(shopId: string, at: Date): Promise<number>;
  /** From now on this person owns it. */
  take(shopId: string, userId: string, at: Date): Promise<void>;
  mark(shopId: string, line: PreparedLine): Promise<void>;
  /** What stands on the copy goes to the public page, and the copy is gone. The keys of pictures that nobody shows any more. */
  publish(shopId: string, o: { readonly sells: boolean; readonly at: Date }): Promise<readonly string[]>;
  /** Everything we typed is deleted. The public page stays as it is. The keys of its files. */
  forget(shopId: string): Promise<readonly string[]>;
  /** Sent before this moment, and nobody has pressed the button. */
  unwanted(before: Date): Promise<readonly string[]>;
}

const DAY = 86_400_000;
const printOf = (secrets: Secrets, email: string): string =>
  secrets.fingerprint(email.trim().toLowerCase()).slice(0, 16);

/** For the button in 5.56. Another address makes another link, and the older one opens nothing. */
export const preparedLink = (secrets: Secrets, shopId: string, to: string): string =>
  secrets.sign(`prepared:${shopId}:${printOf(secrets, to)}`);

export type PreparedState = "open" | "opened" | "ended";
export const stateOfPrepared = (p: PreparedRecord, now: Date): PreparedState =>
  p.openedAt
    ? "opened"
    : p.sentAt && now.getTime() < p.sentAt.getTime() + PREPARED_DAYS * DAY
      ? "open"
      : "ended";

/** Whose link this is. It says nothing about shops that are deleted, or that went to another address since. */
export async function byPreparedLink(
  tx: Tx,
  secrets: Secrets,
  link: string,
): Promise<PreparedRecord & { readonly to: string }> {
  const [kind, shopId, print] = (secrets.readSigned(link) ?? "").split(":");
  const p = kind === "prepared" && shopId ? await tx.prepared.get(shopId) : null;
  if (!p?.to || printOf(secrets, p.to) !== print) throw new NotFound("prepared shop");
  return { ...p, to: p.to };
}

export interface PreparedShopsDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Secrets;
}

export function makePreparedShops({ unit, clock, secrets }: PreparedShopsDeps) {
  const write = (
    tx: Tx,
    us: Us,
    slug: string,
    what: OurAct,
    o: { readonly after?: Readonly<Record<string, unknown>>; readonly because?: string | null } = {},
  ) =>
    tx.ourLog.write({
      by: us.email,
      what,
      about: { kind: "roastery", id: slug },
      at: clock.now(),
      ...o,
    });
  const ours = async (tx: Tx, slug: string): Promise<PreparedRecord> => {
    const id = await tx.ourShops.idOf(slug);
    const p = id ? await tx.prepared.get(id) : null;
    if (!p) throw new NotFound("prepared shop");
    if (p.openedAt) throw new Refused("too_late", { why: "opened" });
    return p;
  };
  const remove = async (tx: Tx, p: PreparedRecord, note: string, by: string): Promise<void> => {
    const now = clock.now();
    await throwAway(tx, await tx.prepared.forget(p.shopId));
    // It stands with what we told them, so nobody types the same shop in again next month.
    await tx.ourListings.contacted({
      listingId: p.listingId,
      how: "email",
      on: localTime(now, p.timeZone).day,
      note,
      by,
      now,
    });
  };
  const publish = async (tx: Tx, shopId: string, sells: boolean): Promise<void> => {
    const p = await tx.prepared.get(shopId);
    if (!p) throw new NotFound("prepared shop");
    if (p.finishedAt) return;
    await throwAway(tx, await tx.prepared.publish(shopId, { sells, at: clock.now() }));
  };

  return {
    // ---- We ---------------------------------------------------------------------------------------------------

    /** "Type their shop in" (Web 10.10). A second press opens the one there is. */
    begin: (us: Us, listingSlug: string, visitedOn: PlainDate): Promise<{ readonly slug: string }> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const l = await tx.ourListings.get(listingSlug);
        if (!l) throw new NotFound("listing");
        if (l.status === "removed") throw new Refused("too_late", { why: "removed" });
        if (l.hasOwner) throw new Refused("too_late", { why: "has_owner" });
        // They sold here before, and their coffees are still there. Their page opens again on Web 10.8.
        if (l.hasLeft) throw new Refused("too_late", { why: "has_left" });
        const before = await tx.prepared.ofPage(l.id);
        if (before?.openedAt) throw new Refused("too_late", { why: "has_owner" });
        if (before) return { slug: before.slug };
        const { slug } = await tx.prepared.begin({ listingId: l.id, by: us.email, visitedOn, at: now });
        await tx.ourListings.contacted({
          listingId: l.id,
          how: "visit",
          on: visitedOn,
          note: "Typed their shop in",
          by: us.email,
          now,
        });
        await write(tx, us, slug, "prepared", { after: { visitedOn } });
        return { slug };
      }),

    /** "Save and finish later". */
    save: (slug: string, o: PreparedAddress): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const p = await ours(tx, slug);
        // Where it went is where it went. Another address needs another email.
        const to = p.sentAt ? p.to : o.to;
        await tx.prepared.address(p.shopId, { ...o, to, personName: o.personName ?? p.personName });
      }),

    /** "Send it to Kim", also once more, or to the right address this time. */
    send: (
      us: Us,
      slug: string,
      o: { readonly to: string; readonly personName: string; readonly message: string | null },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const p = await ours(tx, slug);
        await tx.prepared.address(p.shopId, o);
        const round = await tx.prepared.sent(p.shopId, now);
        await tx.outbox.add({
          kind: "email",
          email: "shop_is_prepared",
          about: { roasteryId: p.shopId, round: String(round) },
        });
        await tx.ourListings.contacted({
          listingId: p.listingId,
          how: "email",
          on: localTime(now, p.timeZone).day,
          note: `Their shop to check, to ${o.personName}`,
          by: us.email,
          now,
        });
        await write(tx, us, slug, "prepared_sent", { after: { to: o.to, person: o.personName } });
      }),

    /** We typed it for nothing: the visit went another way. */
    forget: (us: Us, slug: string, because: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const p = await ours(tx, slug);
        if (because.trim().length < 3) throw new Refused("invalid_request", { field: "because" });
        await write(tx, us, slug, "prepared_deleted", { because: because.trim() });
        await remove(tx, p, "We deleted the shop that we had typed in", us.email);
      }),

    /** Every night: fourteen days and no answer. */
    endUnwanted: async (): Promise<number> => {
      const now = clock.now();
      const due = await unit.run(SYSTEM, (tx) =>
        tx.prepared.unwanted(new Date(now.getTime() - PREPARED_DAYS * DAY)),
      );
      return oneByOne(due, (shopId) =>
        unit.run(SYSTEM, async (tx) => {
          const p = await tx.prepared.get(shopId);
          if (!p || stateOfPrepared(p, now) !== "ended") return 0;
          await remove(tx, p, "No answer in 14 days, so what we had typed is deleted", "by itself");
          return 1;
        }),
      );
    },

    // ---- Whoever has the button --------------------------------------------------------------------------------

    /**
     * Whose inbox the button went to, while it works. The button proves the address, the same as a code would. So somebody
     * new comes in with it at once. Whoever has an account already signs in as always: their orders hang on it.
     */
    whoseButton: (link: string): Promise<{ readonly email: string; readonly name: string } | null> =>
      unit.run(SYSTEM, async (tx) => {
        const p = await byPreparedLink(tx, secrets, link).catch((error: unknown) => {
          if (error instanceof NotFound) return null;
          throw error;
        });
        return p && stateOfPrepared(p, clock.now()) === "open"
          ? { email: p.to.toLowerCase(), name: p.personName ?? "" }
          : null;
      }),

    /** The first press. The page belongs to them from here on, and nothing of it is public yet. */
    take: (person: Claimant, link: string): Promise<{ readonly slug: string }> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const p = await byPreparedLink(tx, secrets, link);
        if (p.to.toLowerCase() !== person.email.toLowerCase()) {
          throw new Refused("not_yours", { why: "other_email", email: p.to });
        }
        const state = stateOfPrepared(p, now);
        if (state === "opened" && (await tx.team.member(p.shopId, person.userId))) return { slug: p.slug };
        if (state !== "open") throw new Refused("code_ended");
        await takePrepared(tx, p, person.userId, now);
        return { slug: p.slug };
      }),

    /** "I do not want this": what we typed is gone the same minute. */
    refuse: (link: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const p = await byPreparedLink(tx, secrets, link);
        if (p.openedAt) throw new Refused("too_late", { why: "opened" });
        await remove(tx, p, "They did not want the shop that we had typed in", "their answer");
      }),

    // ---- Its owner --------------------------------------------------------------------------------------------

    /** "It is right", on one line. It only helps them to see where they are: what counts is the signature. */
    mark: (m: Member, line: PreparedLine): Promise<void> =>
      unit.run(asPerson(m), (tx) => tx.prepared.mark(m.shopId, line)),

    /** "Only keep my page, no orders". */
    keepPage: (m: Member): Promise<void> => unit.run(asPerson(m), (tx) => publish(tx, m.shopId, false)),

    /** "I do not want this after all", before anything of it was public. */
    letGo: (m: Member): Promise<void> =>
      unit.run(asPerson(m), async (tx) => {
        const p = await tx.prepared.get(m.shopId);
        if (!p) throw new NotFound("prepared shop");
        if (p.finishedAt) throw new Refused("too_late", { why: "public" });
        await remove(
          tx,
          p,
          "They looked at the shop that we had typed in, and did not want it",
          "their answer",
        );
      }),

    /** One press, all or nothing: the page is public, the agreement is signed, and we look before it opens. */
    signAndOpen: (
      m: Member,
      o: SignedWith & { readonly on: PlainDate },
    ): Promise<{ readonly opensAt: Date }> =>
      unit.run(asPerson(m), async (tx) => {
        const at = clock.now();
        await publish(tx, m.shopId, true);
        await signIn(tx, m, o, at);
        return askToOpenIn(tx, m, o.on, at);
      }),
  };
}
