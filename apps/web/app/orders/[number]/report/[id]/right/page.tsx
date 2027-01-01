import { getReport } from "@eightblocks/contracts";
import { mayAskIfRight } from "@eightblocks/core/live";
import type { Metadata } from "next";
import { RightForm } from "../../../../../../src/orders/right-form";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { backToOrder, orderFor, type Words, word } from "../../../../../../src/server/order";

export const metadata: Metadata = { title: "Did we get it right?", robots: { index: false } };

/** The answer to the email a week after a problem (Web 5.67). Opening it answers nothing. */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ number: string; id: string }>;
  readonly searchParams: Words;
}) {
  const { number, id } = await params;
  const here = `report/${id}/right`;
  const order = await orderFor(number, here);
  const report = await askForPage(
    getReport,
    { params: { number: order.number, id } },
    paths.order(number, here),
  );
  if (!mayAskIfRight(report.state)) return backToOrder(number);
  const answer = await word(searchParams, "answer");
  return (
    <main id="main">
      <RightForm order={order} report={report} answer={answer === "yes" || answer === "no" ? answer : null} />
    </main>
  );
}
