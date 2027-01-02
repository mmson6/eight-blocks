import type { RoastPlan } from "@eightblocks/contracts";
import { Button } from "@eightblocks/phone/kit/button";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import { Hint } from "../kit/parts";
import { printPackList, printRoastList } from "../print/roast-list";
import { packStamp, planStamp } from "./stamps";

// The plan hangs beside the roaster, and then somebody calls and wants two more bags. The device that printed it says that the paper is old
// (rule 81).

type What = "plan" | "pack";
interface Printed {
  readonly roast: string;
  readonly plan?: string;
  readonly pack?: string;
}
export function usePaper(plan: RoastPlan, what: What) {
  const [printed, setPrinted] = useKept<Printed | null>("printed", null);
  const mine = printed?.roast === plan.id ? printed : null;
  const now = (what === "plan" ? planStamp : packStamp)(plan);
  const print = async () => {
    if (!(await (what === "plan" ? printRoastList : printPackList)(plan))) return;
    setPrinted({ ...mine, roast: plan.id, [what]: now });
  };
  return { isOld: mine?.[what] !== undefined && mine[what] !== now, print: () => void print() };
}

export function OldPaper({ plan, what }: { readonly plan: RoastPlan; readonly what: What }) {
  const { isOld, print } = usePaper(plan, what);
  if (!isOld) return null;
  return (
    <Hint
      icon="printer"
      shade="amber"
      end={
        <Button kind="soft" small narrow onPress={print}>
          Print it again
        </Button>
      }
    >
      {what === "plan"
        ? "The plan has changed since you printed it. The paper is old."
        : "The bags have changed since you printed the list. The paper is old."}
    </Hint>
  );
}
