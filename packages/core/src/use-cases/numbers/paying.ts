import { ASK_YEARS_FROM, type CostKind, TREATMENT } from "../../business/costs";
import type { FileStore } from "../../ports/files";
import { HelperSilent } from "../../ports/helper-silent";
import type { ReceiptReader } from "../../ports/receipt-reader";
import { certificateUntil } from "../../shared/certificate";
import { type Cents, cents } from "../../shared/money";
import { periodAfter } from "../../shared/period";
import { addDays, addMonths, type PlainDate, plainDate } from "../../shared/plain-date";
import { ChangedMeanwhile, NotFound, Refused } from "../../shared/refused";
import type { Member } from "../orders/shop";
import { receiptMatch } from "./costs";
import type { BuyerRow, ReceiptWords } from "./desk";
import type { NumbersDeps, OpenNumbers } from "./open";
import { changing, looking } from "./typing";

// What the shop paid, its receipts, and the two kinds of tax (Web 17.1 to 17.8).

export interface PayingDeps extends NumbersDeps {
  readonly files: FileStore;
  readonly receiptReader: ReceiptReader;
}
export interface ExpenseTyped {
  readonly id: string | null;
  readonly paidOn: PlainDate;
  readonly paidTo: string;
  readonly category: CostKind;
  readonly amount: Cents;
  readonly note: string | null;
  readonly lastsYears: number | null;
  readonly regularId: string | null;
  readonly receiptId: string | null;
  /** "Again and again". Then it is a regular cost, too, and this is its first bill. */
  readonly every?: "week" | "month" | "quarter" | "year" | null;
  /** A loan: what of the payment is interest. The rest pays it back and is no cost. */
  readonly interest?: Cents | null;
}
export interface RegularTyped {
  readonly id: string | null;
  readonly name: string;
  readonly category: CostKind;
  readonly amount: Cents;
  readonly every: "week" | "month" | "quarter" | "year";
  readonly nextOn: PlainDate;
  readonly endedOn: PlainDate | null;
}
/** The tax office can ask for a receipt for a long time. */
const KEEP_RECEIPTS_YEARS = 7;
export const keepUntil = (paidOn: PlainDate): PlainDate => addMonths(paidOn, 12 * KEEP_RECEIPTS_YEARS);
export const NOTHING_READ: ReceiptWords = {
  paidTo: null,
  paidOn: null,
  amount: null,
  orAmount: null,
  category: null,
  currency: null,
  isReceipt: true,
  green: [],
};
const nextTime = (every: RegularTyped["every"], on: PlainDate): PlainDate =>
  every === "week" ? addDays(on, 7) : addMonths(on, every === "month" ? 1 : every === "quarter" ? 3 : 12);

export function makeNumbersPaying(deps: PayingDeps) {
  const change = changing(deps);
  const look = looking(deps);

  /** What a computer reads from a paper, with what we know: this payee was always a repair. */
  const wordsOn = async (key: string): Promise<ReceiptWords> => {
    const { receiptReader, files } = deps;
    if (!receiptReader.works) return NOTHING_READ;
    const bytes = await files.get(key);
    if (!bytes) throw new NotFound("receipt");
    try {
      const type = key.endsWith(".pdf") ? ("application/pdf" as const) : ("image/jpeg" as const);
      return (await receiptReader.read({ bytes, type })) ?? NOTHING_READ;
    } catch (error) {
      // The picture is here. Whoever sent it can type the rest.
      if (error instanceof HelperSilent) return NOTHING_READ;
      throw error;
    }
  };

  return {
    /** A photo of a receipt, or a PDF (Web 17.3). It waits until somebody says yes. */
    sendReceipt: async (m: Member, uploadId: string): Promise<{ readonly id: string }> => {
      const { unit, clock } = deps;
      const who = { kind: "user", userId: m.userId } as const;
      const [key] = await unit.run(who, (tx) => tx.uploads.use([uploadId], "receipt", clock.now()));
      if (!key) throw new NotFound("receipt");
      // Reading takes seconds, so no transaction waits for it.
      const words = await wordsOn(key);
      return change(m, async ({ tx, today, now }) => {
        const payees = await tx.numbers.payees(m.shopId);
        const known = words.paidTo ? payees.get(words.paidTo.toLowerCase()) : undefined;
        const id = await tx.numbers.addReceipt(
          m.shopId,
          {
            fileKey: key,
            cameBy: key.endsWith(".pdf") ? "upload" : "photo",
            from: null,
            words: { ...words, category: known ?? words.category },
            keepUntil: keepUntil(words.paidOn ?? today),
          },
          now,
        );
        return { id };
      });
    },

    /** What was read, and the payment it may belong to. */
    lookAtReceipt: (m: Member, id: string) =>
      look(m, async (at) => {
        const r = await at.tx.numbers.receipt(m.shopId, id);
        const { words } = r;
        // Euros are never taken for dollars: not in the form, not when we look for its payment, not for a pound of green.
        const inDollars = words.currency === null;
        const isOdd =
          words.paidOn !== null && (words.paidOn > at.today || words.paidOn < addMonths(at.today, -18));
        return {
          id: r.id,
          key: r.fileKey,
          isPdf: r.fileKey.endsWith(".pdf"),
          cameBy: r.cameBy,
          from: r.from,
          on: r.on,
          status: r.status,
          isReceipt: words.isReceipt,
          wasRead: words.paidTo !== null || words.amount !== null,
          paidTo: words.paidTo,
          paidOn: isOdd ? null : words.paidOn,
          cents: inDollars ? words.amount : null,
          orCents: inDollars ? words.orAmount : null,
          foreign: words.currency === null ? null : { currency: words.currency, amount: words.amount },
          category: words.category,
          green: words.green.map((g) => ({
            name: g.name,
            pounds: g.pounds,
            centsPerLb: inDollars ? g.centsPerLb : null,
            lotId: lotNamed(at, g.name),
          })),
          match: r.status === "waiting" && inDollars ? receiptMatch(at, words) : null,
          /** The payment it is attached to. */
          of: paymentOf(at, r.id),
        };
      }),
    /** "Yes, attach it" */
    attachReceipt: (m: Member, receiptId: string, expenseId: string): Promise<void> =>
      change(m, async ({ tx, desk, now }) => {
        const r = await tx.numbers.receipt(m.shopId, receiptId);
        const e = desk.expenses.find((x) => x.id === expenseId);
        if (!e) throw new NotFound("cost");
        if (r.status !== "waiting" || e.receiptId !== null) throw new ChangedMeanwhile("receipt");
        await tx.numbers.saveExpense(m.shopId, { ...e, receiptId }, m.userId, now);
        await tx.numbers.useReceipt(m.shopId, receiptId, "used");
      }),
    /** Something that is no cost of the shop. The picture goes away. */
    notACost: async (m: Member, receiptId: string): Promise<void> => {
      const key = await change(m, async ({ tx }) => {
        const r = await tx.numbers.receipt(m.shopId, receiptId);
        if (r.status !== "waiting") throw new ChangedMeanwhile("receipt");
        await tx.numbers.useReceipt(m.shopId, receiptId, "not_a_cost");
        return r.fileKey;
      });
      await deps.files.remove([key]);
    },
    receiptKey: (m: Member, receiptId: string): Promise<string> =>
      deps.unit.look(
        { kind: "user", userId: m.userId },
        async (tx) => (await tx.numbers.receipt(m.shopId, receiptId)).fileKey,
      ),

    /** A payment (Web 17.2). A loan becomes two: the interest is a cost, the rest is not. */
    saveExpense: (m: Member, e: ExpenseTyped): Promise<{ readonly id: string }> =>
      change(m, async (at) => {
        const { tx, desk, today, now } = at;
        if (e.paidOn > addMonths(today, 13) || e.paidOn < addMonths(today, -96))
          throw new Refused("invalid_request", { field: "paidOn" });
        const old = e.id ? desk.expenses.find((x) => x.id === e.id) : null;
        if (e.id && !old) throw new NotFound("cost");
        const isWeekly = TREATMENT[e.category] === "week";
        const lastsYears = isWeekly && e.amount >= ASK_YEARS_FROM && !e.every ? e.lastsYears : null;
        const name = e.paidTo.trim();
        await tx.numbers.start(m.shopId, now);

        let regularId = e.regularId;
        if (regularId && !desk.regular.some((r) => r.id === regularId)) throw new NotFound("regular cost");
        if (e.every && !regularId) {
          regularId = await tx.numbers.saveRegular(
            m.shopId,
            {
              id: null,
              name,
              category: e.category,
              amount: e.amount,
              every: e.every,
              nextOn: nextTime(e.every, e.paidOn),
              startsOn: e.paidOn,
              endedOn: null,
            },
            now,
          );
        }
        const row = {
          paidOn: e.paidOn,
          paidTo: name,
          note: e.note?.trim() || null,
          lastsYears,
          regularId,
          receiptId: e.receiptId ?? old?.receiptId ?? null,
        };
        const interest = e.category === "loan_payback" ? (e.interest ?? 0) : 0;
        if (interest > e.amount) throw new Refused("invalid_request", { field: "interest" });
        let id = old?.id ?? "";
        const rest = cents(e.amount - interest);
        if (rest > 0) {
          id = await tx.numbers.saveExpense(
            m.shopId,
            { ...row, id: e.id, category: e.category, amount: rest },
            m.userId,
            now,
          );
        }
        if (interest > 0) {
          const second = await tx.numbers.saveExpense(
            m.shopId,
            {
              ...row,
              id: rest > 0 ? null : e.id,
              category: "loan_interest",
              amount: cents(interest),
              regularId: null,
            },
            m.userId,
            now,
          );
          if (rest === 0) id = second;
        }
        if (e.receiptId && e.receiptId !== old?.receiptId) {
          await tx.numbers.useReceipt(m.shopId, e.receiptId, "used");
        }
        return { id };
      }),
    deleteExpense: (m: Member, id: string): Promise<void> =>
      change(m, ({ tx }) => tx.numbers.forgetExpense(m.shopId, id)),

    /** What comes back by itself (Web 17.4). */
    saveRegular: (m: Member, r: RegularTyped): Promise<{ readonly id: string }> =>
      change(m, async ({ tx, desk, today, now }) => {
        const old = r.id ? desk.regular.find((x) => x.id === r.id) : null;
        if (r.id && !old) throw new NotFound("regular cost");
        if (r.nextOn < addMonths(today, -13) || r.nextOn > addMonths(today, 25))
          throw new Refused("invalid_request", { field: "nextOn" });
        await tx.numbers.start(m.shopId, now);
        // Another rent from June on: the weeks before keep the old one.
        const isNewPrice =
          old !== null &&
          old !== undefined &&
          old.amount !== r.amount &&
          r.endedOn === null &&
          desk.expenses.some((e) => e.regularId === old.id);
        if (isNewPrice && old && r.nextOn > today) {
          await tx.numbers.saveRegular(m.shopId, { ...old, endedOn: addDays(r.nextOn, -1) }, now);
          return {
            id: await tx.numbers.saveRegular(
              m.shopId,
              { ...r, id: null, name: r.name.trim(), startsOn: r.nextOn },
              now,
            ),
          };
        }
        return {
          id: await tx.numbers.saveRegular(
            m.shopId,
            { ...r, name: r.name.trim(), startsOn: old?.startsOn ?? null },
            now,
          ),
        };
      }),
    /** Typed by mistake: gone from every week. For one that is over there is its last day. */
    deleteRegular: (m: Member, id: string): Promise<void> =>
      change(m, async ({ tx, desk }) => {
        if (desk.expenses.some((e) => e.regularId === id))
          throw new Refused("too_late", { why: "has_payments" });
        await tx.numbers.forgetRegular(m.shopId, id);
      }),

    // ---- sales tax

    saveBuyer: (
      m: Member,
      b: Pick<BuyerRow, "id" | "name" | "email" | "sellsItOn" | "certificate" | "certificateFrom"> & {
        readonly uploadId?: string | null;
      },
    ): Promise<{ readonly id: string }> =>
      change(m, async ({ tx, desk, today, now }) => {
        if (b.id && !desk.buyers.some((x) => x.id === b.id)) throw new NotFound("buyer");
        const name = b.name.trim();
        if (desk.buyers.some((x) => x.id !== b.id && x.name.toLowerCase() === name.toLowerCase()))
          throw new Refused("invalid_request", { field: "name", why: "twice" });
        const [key] = b.uploadId ? await tx.uploads.use([b.uploadId], "receipt", now) : [];
        const has = b.sellsItOn && (b.certificate === "have" || key !== undefined);
        const from = has ? (b.certificateFrom ?? today) : null;
        if (from !== null && (from > today || certificateUntil(from) < addMonths(today, -120)))
          throw new Refused("invalid_request", { field: "certificateFrom" });
        return {
          id: await tx.numbers.saveBuyer(
            m.shopId,
            {
              id: b.id || null,
              name,
              email: b.email,
              sellsItOn: b.sellsItOn,
              certificate: has
                ? "have"
                : b.sellsItOn
                  ? b.certificate === "asked"
                    ? "asked"
                    : "missing"
                  : "missing",
              certificateFrom: from,
              ...(key ? { fileKey: key } : {}),
            },
            now,
          ),
        };
      }),
    deleteBuyer: (m: Member, id: string): Promise<void> =>
      change(m, ({ tx }) => tx.numbers.forgetBuyer(m.shopId, id)),
    buyerPaper: (m: Member, id: string): Promise<string | null> =>
      deps.unit.look({ kind: "user", userId: m.userId }, (tx) => tx.numbers.buyerPaper(m.shopId, id)),
    /** What went to an office in this period. They drink it, so it is taxed. */
    boughtBy: (m: Member, buyerId: string, period: PlainDate, amount: Cents): Promise<void> =>
      change(m, async (at) => {
        const buyer = at.desk.buyers.find((b) => b.id === buyerId && !b.sellsItOn);
        if (!buyer) throw new NotFound("buyer");
        await at.tx.numbers.bought(m.shopId, buyerId, period, amount, m.userId);
      }),

    /** "I filed it" (Web 17.6). The lines stay as they were that day, whatever is typed later. */
    filed: (
      m: Member,
      o: {
        readonly from: PlainDate;
        readonly filedOn: PlainDate;
        readonly paid: Cents | null;
        readonly confirmation: string | null;
      },
    ): Promise<{ readonly next: PlainDate }> =>
      change(m, async (at) => {
        const { tx, today, every, desk } = at;
        const before = periodAfter(every, { from: addDays(o.from, -1), until: addDays(o.from, -1) });
        const tax = await at.taxFor(before);
        if (!tax || tax.from !== o.from || tax.until >= today)
          throw new Refused("invalid_request", { field: "from" });
        if (o.filedOn > today || o.filedOn <= tax.until)
          throw new Refused("invalid_request", { field: "filedOn" });
        const old = desk.filings.find((f) => f.from === o.from && f.filedOn !== null);
        await tx.numbers.file(m.shopId, {
          from: tax.from,
          until: tax.until,
          dueOn: tax.dueOn,
          filedOn: o.filedOn,
          paid: o.paid,
          confirmation: o.confirmation?.trim() || null,
          sheet: old?.sheet ?? { ...tax.sheet },
        });
        // It leaves the bank, and it was never theirs.
        if (o.paid && !old) {
          await tx.numbers.saveExpense(
            m.shopId,
            {
              id: null,
              paidOn: o.filedOn,
              paidTo: at.shop.tax?.site || "Sales tax",
              category: "sales_tax",
              amount: o.paid,
              note: o.confirmation?.trim() || null,
              lastsYears: null,
              regularId: null,
              receiptId: null,
            },
            m.userId,
            at.now,
          );
        }
        const next = await at.taxFor(periodAfter(every, tax));
        return { next: next?.dueOn ?? tax.dueOn };
      }),

    // ---- income tax

    /** "I moved $252" */
    putAside: (m: Member, amount: Cents): Promise<void> =>
      change(m, async (at) => {
        const next = at.incomeTax();
        if (!next) throw new Refused("invalid_request", { field: "share" });
        await at.tx.numbers.aside(
          m.shopId,
          { kind: "put_aside", on: at.today, amount, forDue: next.dueOn },
          m.userId,
          at.now,
        );
      }),
    /** One of the four payments a year. */
    paidIncomeTax: (
      m: Member,
      o: { readonly dueOn: PlainDate; readonly paid: Cents; readonly on: PlainDate },
    ): Promise<void> =>
      change(m, async (at) => {
        const { tx, taxParts, desk, today, now } = at;
        if (!taxParts.some((p) => p.dueOn === o.dueOn)) throw new NotFound("payment");
        if (o.on > today) throw new Refused("invalid_request", { field: "on" });
        if (desk.asides.some((a) => a.kind === "paid" && a.forDue === o.dueOn))
          throw new ChangedMeanwhile("payment");
        await tx.numbers.aside(
          m.shopId,
          { kind: "paid", on: o.on, amount: o.paid, forDue: o.dueOn },
          m.userId,
          now,
        );
        await tx.numbers.saveExpense(
          m.shopId,
          {
            id: null,
            paidOn: o.on,
            paidTo: "Income tax",
            category: "income_tax",
            amount: o.paid,
            note: null,
            lastsYears: null,
            regularId: null,
            receiptId: null,
          },
          m.userId,
          now,
        );
      }),

    // ---- the year

    year: (
      m: Member,
      year: number,
      set: {
        readonly miles?: number | null;
        readonly homeOffice?: number | null;
      },
    ): Promise<void> =>
      change(m, ({ tx, today }) => {
        if (year > Number(today.slice(0, 4)) || year < 2020)
          throw new Refused("invalid_request", { field: "year" });
        return tx.numbers.year(m.shopId, year, set);
      }),
    /** Bags on the shelf on the last day of a year. */
    countShelf: (
      m: Member,
      year: number,
      counts: readonly { readonly sizeId: string; readonly bags: number }[],
    ): Promise<void> =>
      change(m, ({ tx, today }) => {
        const on = plainDate(`${year}-12-31`);
        if (on > addDays(today, 7)) throw new Refused("invalid_request", { field: "year" });
        return tx.numbers.countShelf(m.shopId, on, counts, m.userId);
      }),
  };
}

function paymentOf(at: OpenNumbers, receiptId: string) {
  const e = at.desk.expenses.find((x) => x.receiptId === receiptId);
  return e ? { id: e.id, paidTo: e.paidTo, on: e.paidOn, cents: e.amount } : null;
}

/** "Guji Hambela G1 Natural" on an invoice is the lot "Ethiopia Guji Hambela". Null: a new one. */
function lotNamed(at: OpenNumbers, name: string): string | null {
  const said = name.toLowerCase().split(/[^a-z0-9]+/);
  const hits = at.desk.lots
    .filter((l) => !l.closed)
    .map((l) => ({
      id: l.id,
      n: l.name
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 2 && said.includes(w)).length,
    }))
    .filter((h) => h.n > 0)
    .sort((a, b) => b.n - a.n);
  return hits[0] && hits[0].n > (hits[1]?.n ?? 0) ? hits[0].id : null;
}
