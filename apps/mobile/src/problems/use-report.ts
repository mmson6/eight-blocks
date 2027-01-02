import { getReport, type Order, type ProblemKind, reportProblem } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { renewOrders } from "../orders/use-order";
import { paths } from "../paths";

export interface Wish {
  readonly kind: ProblemKind;
  readonly item?: string | null;
  readonly bags?: number;
  readonly wants?: "new_bag" | "refund" | null;
  readonly note?: string | null;
  readonly photos?: readonly string[];
  readonly answers?: Readonly<Record<string, string>>;
  readonly phone?: string;
}

export const inReport = (o: Order, wish: Wish) => ({
  params: { number: o.number },
  body: {
    kind: wish.kind,
    item: wish.item ?? null,
    bags: wish.bags ?? 1,
    wants: wish.wants ?? null,
    note: wish.note?.trim() || null,
    photos: [...(wish.photos ?? [])],
    answers: { ...wish.answers },
    phone: wish.phone ?? null,
  },
});

/** Sends a report and opens the page that comes next. */
export function useReport(o: Order) {
  const router = useRouter();
  const press = usePress();
  const send = (wish: Wish): Promise<boolean> =>
    press.run(
      async (key) => {
        const { reportId, next } = await ask(reportProblem, inReport(o, wish), { key });
        feel.done();
        void renewOrders();
        if (next === "choose") router.dismissTo(paths.order(o.number));
        else if (next === "asked_shop" && wish.kind === "not_found") router.replace(paths.talk(o.number));
        else {
          // After a tip it is the same report, and its page is below this one. It says something else now.
          await renew(getReport);
          router.dismissTo(paths.report(o.number, reportId));
        }
      },
      (error) => {
        if (error.code !== "too_late") return null;
        return error.details.why === "report_days"
          ? `It is more than ${w.count(Number(error.details.days), "day")} ago, so this does not work by itself anymore. Write to us, and a person looks at it.`
          : "This does not fit the order anymore. Open it again to see how it stands.";
      },
    );
  return { ...press, send };
}
