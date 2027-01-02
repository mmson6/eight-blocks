import { lookAtProblem, type Order, type ProblemKind } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";

/** What has to be known before a report is sent. */
export const useLookAt = (o: Order, kind: ProblemKind, item?: string) =>
  useAsk(
    lookAtProblem,
    { params: { number: o.number }, query: { kind, ...(item ? { item } : {}) } },
    { last: true },
  );
