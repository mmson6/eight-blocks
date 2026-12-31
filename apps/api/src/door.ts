import type { Role, SignedIn } from "@eightblocks/adapters";
import type { App } from "@eightblocks/backend";
import type { Door, EndpointSpec } from "@eightblocks/contracts";
import { isDevice, NotFound, Refused, VISITOR, type Who } from "@eightblocks/core";
import type { FastifyRequest } from "fastify";

/** Who came in, and as what. */
export interface Entered {
  readonly who: Who;
  /** The person with an account, if there is one. */
  readonly me: SignedIn | null;
  /** Only behind the doors of a shop. `isDevice`: a tablet of the shop, and nobody has said "It is me" on it. */
  readonly shop: {
    readonly id: string;
    readonly role: Role;
    readonly isDevice?: boolean;
    /** Somebody has signed this tablet out. It hands in what was tapped before that moment, and nothing else. */
    readonly wasUntil?: Date;
  } | null;
  /** One of us reads the numbers of a shop, while its owner allows it. Nothing can be changed. */
  readonly lookingUntil?: Date;
  /** One of us types a shop in for its owner, who has not opened it yet (Web 10.23). */
  readonly weType?: true;
  /** Only behind our own doors. */
  readonly us: {
    readonly can: "everything" | "answer_customers";
    readonly email: string;
    readonly name: string;
  } | null;
}

export const GUEST_COOKIE = "eb_guest";

/** The payments this browser made without an account. The cookie is signed, so nobody can write one. */
export function guestCheckouts(request: FastifyRequest): string[] {
  const raw = request.cookies[GUEST_COOKIE];
  const read = raw ? request.unsignCookie(raw) : null;
  return read?.valid && read.value ? read.value.split(".").filter(Boolean) : [];
}

export function headersOf(request: FastifyRequest): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  return headers;
}

const SHOP_ROLES: Readonly<Partial<Record<Door, readonly Role[]>>> = {
  staff: ["owner", "manager", "staff"],
  manager: ["owner", "manager"],
  owner: ["owner"],
  member: ["owner", "manager", "staff", "accountant"],
  numbers: ["owner", "manager", "accountant"],
};

/** What a tablet of a shop asks outside of its shop: which one it is, and where its notices go. */
const DEVICE_MAY: readonly string[] = ["myShops", "keepTeamPhone", "dropTeamPhone"];

/** So long a passkey opens our own doors (Web 10.18). The next morning we ask for it again. */
const PASSKEY_HOURS = 12;
export const passkeyIsFresh = (me: SignedIn, now: Date): boolean =>
  me.withPasskeyAt !== null && now.getTime() - me.withPasskeyAt.getTime() < PASSKEY_HOURS * 3_600_000;

/** Beside the numbers. On a phone nobody finds them without the menu. */
const LOOKS_ALSO = ["getWork", "getShopMenu"];
/** One of us, at a shop whose owner lets us look until tonight. Each page that we open is written down. */
async function lookIn(app: App, me: SignedIn, shop: string, call: string): Promise<Entered | null> {
  // To look is not to take along.
  if (call === "getEverything") return null;
  const now = app.clock.now();
  const staff = await app.people.ourStaff(me.email);
  if (!staff || !passkeyIsFresh(me, now)) return null;
  const open = await app.people.letsUsLook(shop, now);
  if (!open) return null;
  if (call !== "getWork") await app.noteLook({ email: me.email }, open.id, call);
  return {
    who: { kind: "support", roasteryId: open.id },
    me,
    shop: { id: open.id, role: "accountant" },
    lookingUntil: open.until,
    us: { can: staff.can, email: me.email, name: staff.name },
  };
}

/** One of us, at a shop that we type in after a visit. From the owner's first press on it is closed for us. */
async function typeIn(app: App, me: SignedIn, shop: string): Promise<Entered | null> {
  const staff = await app.people.ourStaff(me.email);
  const typed = staff && (await app.people.weTypeIn(shop));
  if (!typed) return null;
  if (!passkeyIsFresh(me, app.clock.now())) throw new Refused("passkey_needed");
  return {
    who: { kind: "user", userId: me.userId },
    me,
    shop: { id: typed.id, role: "manager" },
    weType: true,
    us: { can: staff.can, email: me.email, name: staff.name },
  };
}

/**
 * Every door asks who is there, and lets nobody in by accident: an endpoint names its door, and a name this
 * function does not know is closed. The database asks once more by itself (row-level security).
 */
export async function enter(
  app: App,
  { door, id: call, weType, person }: Pick<EndpointSpec, "door" | "id" | "weType" | "person">,
  request: FastifyRequest,
): Promise<Entered> {
  const params = (request.params ?? {}) as Record<string, string | undefined>;
  if (door === "machine") return { who: { kind: "system" }, me: null, shop: null, us: null };

  const me = await app.signIn.whoIs(headersOf(request));
  const asMyself: Who = me ? { kind: "user", userId: me.userId } : VISITOR;

  switch (door) {
    case "everybody":
      return { who: asMyself, me, shop: null, us: null };

    case "signed_in":
      if (!me) throw new Refused("sign_in");
      // A tablet of a shop is signed in, and it has no account: no orders, no cards, nothing to delete.
      if (isDevice(me.userId) && !DEVICE_MAY.includes(call)) throw new Refused("not_yours");
      return { who: asMyself, me, shop: null, us: null };

    case "customer": {
      // Their own order, on every device. Asked here, once for all calls. What the call does behind the door may run as our own system.
      const which = params.number ? { number: params.number } : { checkoutId: params.id ?? "" };
      if (me && (await app.people.isTheirs(me.userId, which)))
        return { who: asMyself, me, shop: null, us: null };
      // A guest is known by the payment. Somebody who signed in later may still have one in this browser.
      const mine = guestCheckouts(request);
      const wanted = params.number
        ? await app.people.checkoutOf(params.number, mine)
        : params.id && mine.includes(params.id)
          ? params.id
          : null;
      if (wanted) return { who: { kind: "guest", checkoutId: wanted }, me, shop: null, us: null };
      if (!me) throw new Refused("sign_in");
      throw new NotFound("order");
    }

    case "staff":
    case "manager":
    case "owner":
    case "member":
    case "numbers": {
      if (!me) throw new Refused("sign_in");
      const at = params.shop ? await app.people.workAt(me.userId, params.shop, app.clock.now()) : null;
      if (
        !at &&
        params.shop &&
        request.method === "GET" &&
        (door === "numbers" || LOOKS_ALSO.includes(call))
      ) {
        const looking = await lookIn(app, me, params.shop, call);
        if (looking) return looking;
      }
      if (!at && params.shop && weType) {
        const typing = await typeIn(app, me, params.shop);
        if (typing) return typing;
      }
      if (!at && params.shop && call === "sendTaps") {
        const was = await app.people.wasTablet(me.userId, params.shop);
        if (was)
          return {
            who: asMyself,
            me,
            shop: { id: was.id, role: "staff", isDevice: true, wasUntil: was.signedOutAt },
            us: null,
          };
      }
      // Somebody else's shop looks like one that does not exist.
      if (!at) throw new NotFound("roastery");
      // A tablet that everybody touches: what only a person may do waits for a yes on a phone.
      if (at.isDevice && (person || !SHOP_ROLES[door]?.includes("staff"))) throw new Refused("its_me_needed");
      if (!SHOP_ROLES[door]?.includes(at.role)) throw new Refused("not_yours", { needs: door });
      return {
        who: at.actsFor ? { kind: "user", userId: at.actsFor } : asMyself,
        me,
        shop: { id: at.id, role: at.role, isDevice: at.isDevice },
        us: null,
      };
    }

    case "us":
    case "us_everything": {
      const staff = me ? await app.people.ourStaff(me.email) : null;
      // Who is not one of us does not even learn that there is a door.
      if (!me || !staff) throw new NotFound("page");
      if (!passkeyIsFresh(me, app.clock.now())) throw new Refused("passkey_needed");
      if (door === "us_everything" && staff.can !== "everything")
        throw new Refused("not_yours", { needs: door });
      return {
        who: { kind: "system" },
        me,
        shop: null,
        us: { can: staff.can, email: me.email, name: staff.name },
      };
    }

    default: {
      const unknown: never = door;
      throw new Error(`No such door: ${String(unknown)}`);
    }
  }
}
