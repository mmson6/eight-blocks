import type { FoundStep } from "../../business/find-steps";
import type { OpenNumbers } from "./open";

// A step for a page or an email, with the names in it that people know: "Guji", "Lakefront Coffee Traders".

export type NamedStep = ReturnType<typeof namedStep>;

export function namedStep(
  at: Pick<OpenNumbers, "coffeeWord" | "lotWord" | "desk" | "shop">,
  step: FoundStep,
) {
  const { coffeeWord, lotWord, desk, shop } = at;
  const base = { about: step.about, due: step.due, worthCents: step.worthCents };
  const supplier = (id: string | null) => desk.suppliers.find((s) => s.id === id)?.name ?? null;
  switch (step.kind) {
    case "order_green":
      return {
        ...base,
        kind: step.kind,
        supplierId: step.detail.supplierId,
        supplier: supplier(step.detail.supplierId),
        lots: step.detail.lots.map((l) => ({ id: l.lotId, name: lotWord(l.lotId), bags: l.bags })),
        runsOutOn: step.detail.runsOutOn,
        leadDays: step.detail.leadDays,
        cents: step.detail.cents,
      };
    case "sales_tax":
      return { ...base, kind: step.kind, ...step.detail };
    case "income_tax":
      return { ...base, kind: step.kind, ...step.detail };
    case "tax_rate":
      return { ...base, kind: step.kind, ...step.detail };
    case "license":
      return { ...base, kind: step.kind };
    case "page_date":
      return {
        ...base,
        kind: step.kind,
        coffeeId: step.detail.coffeeId,
        name: coffeeWord(step.detail.coffeeId),
        pageSays: step.detail.pageSays,
        endsOn: step.detail.endsOn,
      };
    case "cash_tight":
      return { ...base, kind: step.kind, ...step.detail };
    case "renewal":
      return { ...base, kind: step.kind, ...step.detail };
    case "season":
      return { ...base, kind: step.kind, ...step.detail };
    case "batch_loss":
      return {
        ...base,
        kind: step.kind,
        ...step.detail,
        name: coffeeWord(step.detail.coffeeId),
      };
    case "problem_pattern":
      return { ...base, kind: step.kind, ...step.detail };
    case "quiet_regulars":
      return { ...base, kind: step.kind, ...step.detail };
    case "raise_price":
      return { ...base, kind: step.kind, ...step.detail, name: coffeeWord(step.detail.coffeeId) };
    case "menu_order":
      return { ...base, kind: step.kind, names: step.detail.coffeeIds.map(coffeeWord) };
    case "two_pound":
      return { ...base, kind: step.kind, ...step.detail, name: coffeeWord(step.detail.coffeeId) };
    case "coffee_set":
      return { ...base, kind: step.kind, ...step.detail };
    case "bill_jumped":
      return { ...base, kind: step.kind, ...step.detail };
    case "make_it_exact":
      return {
        ...base,
        kind: step.kind,
        ...step.detail,
        name:
          step.detail.coffeeId === null
            ? null
            : (shop.page.find((p) => p.id === step.detail.coffeeId)?.name ??
              coffeeWord(step.detail.coffeeId)),
      };
  }
}
