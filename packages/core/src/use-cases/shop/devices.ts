import type { Secrets } from "../../ports/secrets";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import type { PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import type { Platform } from "../account/phones";
import type { Member } from "../orders/shop";
import type { Tx } from "../tx";

// A tablet or a phone that belongs to the shop and to nobody (docs/decisions/0039, roasters 12.1 to 12.17). An owner or a manager lets it in
// with a code. It can do what staff can, and it stays when somebody leaves. "It is me" opens more for ten minutes.

export const DEVICE = {
  codeMinutes: 10,
  codeLetters: 6,
  /** "It is me": so long, and so often in ten minutes. */
  itsMeMinutes: 10,
  itsMeAsks: 3,
  codeTries: 5,
  /** So many codes by email for one "It is me". */
  codeMails: 3,
  quietMinutes: 60,
  /** So long after somebody has signed it out, what was tapped before is still taken. */
  lateDays: 3,
} as const;
const MINUTE = 60_000;

/** The sign-in of a tablet or a phone that belongs to a shop. It is nobody's account. */
export const deviceUser = (deviceId: string): string => `device-${deviceId}`;
export const isDevice = (userId: string): boolean => userId.startsWith("device-");

export type DeviceKind = "tablet" | "phone";
export type DevicePlace = "counter" | "roaster" | "packing" | "all";
export type WhenHere = "until_tap" | "once" | "show" | "nothing";
export type WhenSold = "once" | "show" | "nothing";

/** Without an answer of its own. Beside the roaster and at the packing table a line says it, without a sound. */
export const whenHereAt = (d: {
  readonly place: DevicePlace | null;
  readonly whenHere: WhenHere | null;
}): WhenHere =>
  d.whenHere ?? (d.place === null || d.place === "counter" || d.place === "all" ? "until_tap" : "show");

export interface ShopDevice {
  readonly id: string;
  readonly shopId: string | null;
  readonly userId: string | null;
  readonly kind: DeviceKind;
  readonly platform: Platform;
  readonly model: string;
  readonly codeUntil: Date | null;
  readonly secretHash: string;
  readonly signedOutAt: Date | null;
  readonly place: DevicePlace | null;
  readonly number: number;
  readonly whenHere: WhenHere | null;
  readonly whenSold: WhenSold;
  readonly printsSold: boolean;
  readonly staysOn: boolean;
  readonly quietUntil: Date | null;
  readonly seenAt: Date | null;
  readonly battery: number | null;
  readonly isCharging: boolean | null;
  readonly version: string | null;
  readonly canRing: boolean | null;
  readonly soundGoesTo: string | null;
  readonly isBehind: boolean;
  readonly toldSilentOn: PlainDate | null;
  readonly ringAskedAt: Date | null;
  readonly actsFor: string | null;
  readonly actsUntil: Date | null;
}
export type DeviceChange = Partial<
  Pick<
    ShopDevice,
    | "place"
    | "number"
    | "whenHere"
    | "whenSold"
    | "printsSold"
    | "staysOn"
    | "quietUntil"
    | "seenAt"
    | "battery"
    | "isCharging"
    | "version"
    | "canRing"
    | "soundGoesTo"
    | "isBehind"
    | "toldSilentOn"
    | "ringAskedAt"
    | "actsFor"
    | "actsUntil"
  >
>;
/** "Is it you, at the counter?" */
export interface ItsMe {
  readonly id: string;
  readonly deviceId: string;
  readonly userId: string;
  readonly askedAt: Date;
  readonly until: Date;
  readonly codeHash: string | null;
  readonly tries: number;
  readonly answer: "yes" | "no" | null;
}

export interface ShopDevices {
  /** It shows a code, and waits for a yes. An older question of the same device is gone. */
  asks(o: {
    readonly kind: DeviceKind;
    readonly platform: Platform;
    readonly model: string;
    readonly code: string;
    readonly codeUntil: Date;
    readonly secretHash: string;
    readonly at: Date;
  }): Promise<{ readonly id: string }>;
  /** Locks it. */
  byCode(code: string): Promise<ShopDevice | null>;
  /** Locks it. */
  get(id: string): Promise<ShopDevice | null>;
  /** The one with this sign-in, unless it was signed out. Locks it. */
  ofUser(userId: string): Promise<ShopDevice | null>;
  /** All of a shop that are signed in, the oldest first. */
  of(shopId: string): Promise<readonly ShopDevice[]>;
  /** It is on the team from now on, and can sign in by itself. */
  add(
    id: string,
    o: { readonly shopId: string; readonly name: string; readonly by: string; readonly at: Date },
  ): Promise<void>;
  /** Everything it knew ends. What it has tapped before is still taken for three days. */
  signOut(id: string, o: { readonly by: string; readonly at: Date }): Promise<void>;
  change(id: string, set: DeviceChange): Promise<void>;
  /** The name under which it stands in the history of an order: "Counter 2". */
  rename(userId: string, name: string): Promise<void>;
  ask(o: {
    readonly deviceId: string;
    readonly userId: string;
    readonly at: Date;
    readonly until: Date;
  }): Promise<{ readonly id: string }>;
  /** Locks it. */
  asked(id: string): Promise<ItsMe | null>;
  /** The newest one of this tablet that is still open. Locks it. */
  openAsk(deviceId: string, now: Date): Promise<ItsMe | null>;
  askedSince(deviceId: string, since: Date): Promise<number>;
  askCode(id: string, codeHash: string): Promise<void>;
  wrongCode(id: string): Promise<void>;
  answered(id: string, answer: "yes" | "no", at: Date): Promise<void>;
}

interface Deps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Secrets;
}
/** Which tablet of a shop calls. */
export interface AtDevice {
  readonly userId: string;
  readonly shopId: string;
}

const PLACE_NAMES: Readonly<Record<DevicePlace, string>> = {
  counter: "Counter",
  roaster: "Roaster",
  packing: "Packing table",
  all: "Tablet",
};
/** "Counter", and "Counter 2" for the second one. It is also the name in the history of an order. */
export const deviceName = (d: Pick<ShopDevice, "kind" | "place" | "number">): string => {
  const name = d.kind === "phone" ? "The shop’s phone" : d.place ? PLACE_NAMES[d.place] : "Tablet";
  return d.number > 1 ? `${name} ${d.number}` : name;
};

/** No letter that looks like a number, because somebody may have to type it. */
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** Six of them out of a long word that nobody can guess. */
const codeFrom = (secrets: Secrets): string => {
  const digits = secrets.fingerprint(secrets.token()).replace(/[^0-9a-f]/gi, "");
  let code = "";
  for (let i = 0; code.length < DEVICE.codeLetters; i += 4)
    code += LETTERS[Number.parseInt(digits.slice(i, i + 4) || "0", 16) % LETTERS.length] ?? "A";
  return code;
};

export function makeShopDevices({ unit, clock, secrets }: Deps) {
  const isTheirs = (d: ShopDevice | null, secret: string): d is ShopDevice =>
    d !== null && d.secretHash === secrets.fingerprint(secret);
  const mine = async (tx: Tx, at: AtDevice): Promise<ShopDevice> => {
    const d = await tx.shopDevices.ofUser(at.userId);
    if (!d || d.shopId !== at.shopId) throw new NotFound("device");
    return d;
  };
  const theirs = async (tx: Tx, shopId: string, id: string): Promise<ShopDevice> => {
    const d = await tx.shopDevices.get(id);
    if (!d || d.shopId !== shopId || d.signedOutAt !== null) throw new NotFound("device");
    return d;
  };
  /** The next free number at the same place, so that there are never two that are called "Counter". */
  const numberAt = async (tx: Tx, d: ShopDevice, shopId: string, place: DevicePlace | null) => {
    const others = (await tx.shopDevices.of(shopId)).filter(
      (x) => x.id !== d.id && x.kind === d.kind && x.place === place,
    );
    let number = 1;
    while (others.some((x) => x.number === number)) number++;
    return number;
  };
  const actFor = (tx: Tx, d: ShopDevice, userId: string, now: Date) =>
    tx.shopDevices.change(d.id, {
      actsFor: userId,
      actsUntil: new Date(now.getTime() + DEVICE.itsMeMinutes * MINUTE),
    });

  return {
    /** "Scan it with your phone": a tablet that nobody knows shows a code (12.2, 1.7). */
    asks: (o: {
      readonly kind: DeviceKind;
      readonly platform: Platform;
      readonly model: string;
      readonly secret: string;
    }): Promise<{ readonly id: string; readonly code: string; readonly until: Date }> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const code = codeFrom(secrets);
        const until = new Date(now.getTime() + DEVICE.codeMinutes * MINUTE);
        const { id } = await tx.shopDevices.asks({
          kind: o.kind,
          platform: o.platform,
          model: o.model.trim() || "Tablet",
          code,
          codeUntil: until,
          secretHash: secrets.fingerprint(o.secret),
          at: now,
        });
        return { id, code, until };
      }),

    /** The tablet asks every few seconds whether somebody has said yes. */
    stands: (id: string, secret: string): Promise<"waits" | "added" | "ended"> =>
      unit.look(SYSTEM, async (tx) => {
        const d = await tx.shopDevices.get(id);
        if (!isTheirs(d, secret) || d.signedOutAt !== null) return "ended";
        if (d.userId !== null) return "added";
        return d.codeUntil !== null && d.codeUntil > clock.now() ? "waits" : "ended";
      }),

    /** For its own sign-in, which is not one of a person. null: nobody has let it in. */
    signsIn: (id: string, secret: string): Promise<{ readonly userId: string } | null> =>
      unit.look(SYSTEM, async (tx) => {
        const d = await tx.shopDevices.get(id);
        return isTheirs(d, secret) && d.userId !== null && d.signedOutAt === null
          ? { userId: d.userId }
          : null;
      }),

    /** What a phone has read in the code: "Add this iPad to Blue Door?" (8.14) */
    behindCode: (code: string): Promise<Pick<ShopDevice, "kind" | "platform" | "model">> =>
      unit.look(SYSTEM, async (tx) => {
        const d = await tx.shopDevices.byCode(code.toUpperCase());
        if (!d || d.userId !== null || d.codeUntil === null || d.codeUntil <= clock.now())
          throw new Refused("code_ended", { why: "device" });
        return { kind: d.kind, platform: d.platform, model: d.model };
      }),

    /** "Yes, add it" */
    add: (m: Member, code: string): Promise<{ readonly id: string }> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const d = await tx.shopDevices.byCode(code.toUpperCase());
        if (!d || d.codeUntil === null || d.codeUntil <= now)
          throw new Refused("code_ended", { why: "device" });
        // The second tap on "Yes".
        if (d.shopId === m.shopId) return { id: d.id };
        if (d.userId !== null) throw new Refused("code_ended", { why: "device" });
        const number = await numberAt(tx, d, m.shopId, null);
        await tx.shopDevices.add(d.id, {
          shopId: m.shopId,
          name: deviceName({ kind: d.kind, place: null, number }),
          by: m.userId,
          at: now,
        });
        if (number > 1) await tx.shopDevices.change(d.id, { number });
        return { id: d.id };
      }),

    signOut: (m: Member, id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const d = await tx.shopDevices.get(id);
        if (!d || d.shopId !== m.shopId) throw new NotFound("device");
        if (d.signedOutAt === null) await tx.shopDevices.signOut(id, { by: m.userId, at: clock.now() });
      }),

    /** Until when somebody can act on this tablet after "It is me". null: nobody does. */
    actsUntil: (userId: string): Promise<Date | null> =>
      unit.look(SYSTEM, async (tx) => (await tx.shopDevices.ofUser(userId))?.actsUntil ?? null),

    /** "Let it ring now", from another phone, or from our own page about a shop. */
    letRing: (shopId: string, id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        await theirs(tx, shopId, id);
        await tx.shopDevices.change(id, { ringAskedAt: clock.now() });
      }),

    /** Where it stands, and what it does (12.3, 12.4). From the tablet itself, or from the list of an owner (8.10). */
    set: (
      at: AtDevice | { readonly shopId: string; readonly id: string },
      to: {
        readonly place?: DevicePlace;
        readonly whenHere?: WhenHere;
        readonly whenSold?: WhenSold;
        readonly printsSold?: boolean;
        readonly staysOn?: boolean;
        /** "Quiet for an hour" (12.15). */
        readonly quiet?: boolean;
      },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const d = "id" in at ? await theirs(tx, at.shopId, at.id) : await mine(tx, at);
        const { quiet, place, ...rest } = to;
        if (place !== undefined && d.kind === "phone")
          throw new Refused("invalid_request", { field: "place" });
        const moved = place !== undefined && place !== d.place;
        const number = moved ? await numberAt(tx, d, at.shopId, place) : d.number;
        await tx.shopDevices.change(d.id, {
          ...rest,
          // A new place needs something else, so what was chosen for the old one goes.
          ...(moved ? { place, number, ...(rest.whenHere === undefined ? { whenHere: null } : {}) } : {}),
          ...(quiet === undefined
            ? {}
            : { quietUntil: quiet ? new Date(now.getTime() + DEVICE.quietMinutes * MINUTE) : null }),
        });
        if (moved && d.userId) await tx.shopDevices.rename(d.userId, deviceName({ ...d, place, number }));
      }),

    /** What it says of itself, with every question whether something is new. */
    says: (
      at: AtDevice,
      o: Pick<DeviceChange, "battery" | "isCharging" | "version" | "canRing" | "soundGoesTo" | "isBehind">,
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const d = await mine(tx, at);
        await tx.shopDevices.change(d.id, { ...o, isBehind: o.isBehind ?? false, seenAt: clock.now() });
      }),

    // ---- "It is me" (12.8, 12.17, 8.15) ----

    /** A notice goes to this person's phone. If they have none with our notices, the question waits in their app. */
    askPerson: (at: AtDevice, person: string): Promise<{ readonly id: string; readonly until: Date }> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const d = await mine(tx, at);
        const role = await tx.team.roleOf(at.shopId, person);
        if (role === null) throw new NotFound("member");
        const since = new Date(now.getTime() - DEVICE.itsMeMinutes * MINUTE);
        if ((await tx.shopDevices.askedSince(d.id, since)) >= DEVICE.itsMeAsks)
          throw new Refused("too_often");
        const until = new Date(now.getTime() + DEVICE.itsMeMinutes * MINUTE);
        const { id } = await tx.shopDevices.ask({ deviceId: d.id, userId: person, at: now, until });
        await tx.outbox.add({ kind: "email", email: "is_it_you", about: { askId: id } });
        return { id, until };
      }),

    /** What they have said on their phone. The tablet asks while it waits. */
    said: (at: AtDevice, id: string): Promise<"nothing" | "yes" | "no" | "too_late"> =>
      unit.run(SYSTEM, async (tx) => {
        const d = await mine(tx, at);
        const ask = await tx.shopDevices.asked(id);
        if (ask?.deviceId !== d.id) throw new NotFound("its_me");
        return ask.answer ?? (ask.until <= clock.now() ? "too_late" : "nothing");
      }),

    /** "My phone is not here": six numbers by email. */
    askByEmail: (at: AtDevice, id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const d = await mine(tx, at);
        const ask = await tx.shopDevices.asked(id);
        if (ask?.deviceId !== d.id || ask.answer !== null || ask.until <= clock.now())
          throw new Refused("code_ended", { why: "its_me" });
        // Each new code can be guessed five times, and each one is an email.
        let isAllowed = false;
        for (let n = 1; n <= DEVICE.codeMails && !isAllowed; n++)
          isAllowed = await tx.once(`its_me_mail:${id}:${n}`);
        if (!isAllowed) throw new Refused("too_often", { why: "its_me_mail" });
        const code = secrets.code(6);
        await tx.shopDevices.askCode(id, secrets.fingerprint(`${id}:${code}`));
        await tx.outbox.add({ kind: "email", email: "is_it_you_code", about: { askId: id, code } });
      }),

    typeCode: (at: AtDevice, id: string, code: string): Promise<void> =>
      // A wrong code has to be counted, so it is no reason to undo everything.
      unit
        .run(SYSTEM, async (tx) => {
          const now = clock.now();
          const d = await mine(tx, at);
          const ask = await tx.shopDevices.asked(id);
          if (
            ask?.deviceId !== d.id ||
            ask.answer === "no" ||
            ask.until <= now ||
            ask.tries >= DEVICE.codeTries
          )
            return "ended";
          if (ask.answer === "yes") return "right";
          if (ask.codeHash === null || ask.codeHash !== secrets.fingerprint(`${id}:${code.trim()}`)) {
            await tx.shopDevices.wrongCode(id);
            return "wrong";
          }
          await tx.shopDevices.answered(id, "yes", now);
          await actFor(tx, d, ask.userId, now);
          return "right";
        })
        .then((how) => {
          if (how === "ended") throw new Refused("code_ended", { why: "its_me" });
          if (how === "wrong") throw new Refused("code_wrong");
        }),

    /** From their own phone: "Yes, it is me", or "No". */
    answer: (userId: string, id: string, isMe: boolean): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const ask = await tx.shopDevices.asked(id);
        if (ask?.userId !== userId) throw new NotFound("its_me");
        if (ask.answer !== null) return;
        if (ask.until <= now) throw new Refused("code_ended", { why: "its_me" });
        await tx.shopDevices.answered(id, isMe ? "yes" : "no", now);
        const d = isMe ? await tx.shopDevices.get(ask.deviceId) : null;
        // Signed out in between, or this person has left the team.
        if (d?.shopId && d.signedOutAt === null && (await tx.team.roleOf(d.shopId, userId)) !== null)
          await actFor(tx, d, userId, now);
      }),

    /** "End", a dark screen, or another app: the numbers are gone. */
    endPerson: (at: AtDevice): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const d = await mine(tx, at);
        await tx.shopDevices.change(d.id, { actsFor: null, actsUntil: null });
      }),
  };
}
export type DevicesOfShops = ReturnType<typeof makeShopDevices>;
