import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { type MistakeSide, patternOf, withoutValues } from "../../shared/mistake";
import { NotFound } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import type { Tx } from "../tx";

// "That is our mistake, and we already know about it" (Web 10.30). This is how we know.

export interface Mistake {
  readonly side: MistakeSide;
  /** `POST /v1/shop/checkout`, `/[market]/roasters/[slug]`, `job payouts`. */
  readonly place: string;
  readonly said: string;
  /** The word to look for in the log. */
  readonly trace: string | null;
  /** "Safari on iPhone", from a browser. */
  readonly device: string | null;
}
export interface OurMistake extends Mistake {
  readonly id: string;
  readonly times: number;
  readonly firstAt: Date;
  readonly lastAt: Date;
  readonly fixedAt: Date | null;
}

/** Behind `Tx`. */
export interface OurMistakes {
  /** The first time, or once more. One that we called fixed begins again from one. */
  note(m: Mistake, at: Date): Promise<void>;
  /** The open ones first, each half with the newest on top. */
  all(): Promise<OurMistake[]>;
  /** False: there is no open one with this id. */
  fix(id: string, at: Date): Promise<boolean>;
}

/** A single browser can be odd. So often the same thing has to happen in browsers before we are told. */
export const BROWSERS_BEFORE_WE_HEAR = 3;
/** More than so many mistakes in ten minutes: something is broken for many, and the phone rings. */
export const MISTAKES_THAT_RING = 10;

export function makeOurMistakes({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) {
  const note = (m: Mistake): Promise<void> => unit.run(SYSTEM, (tx) => tx.mistakes.note(m, clock.now()));
  return {
    note,
    /** From outside, so nothing in it is believed: it is cleaned once more before it is kept. */
    heard: (m: Mistake): Promise<void> =>
      note({ ...m, place: patternOf(m.place), said: withoutValues(m.said) || "Nothing" }),
    list: (): Promise<OurMistake[]> => unit.look(SYSTEM, (tx) => tx.mistakes.all()),
    fix: (id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        if (!(await tx.mistakes.fix(id, clock.now()))) throw new NotFound("mistake");
      }),
  };
}
