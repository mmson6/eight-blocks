import { useGo } from "@eightblocks/phone/kit/go";
import { feel } from "@eightblocks/phone/platform/feel";
import { useState } from "react";
import { useArea } from "../me/visitor";
import { paths } from "../paths";
import { findMe } from "./find";
import { farAway } from "./too-far";

const SAYS = {
  refused: "Your phone keeps it to itself. That is fine: type your area.",
  failed: "Your phone did not find it. Type your area.",
} as const;

/** "Use my location", wherever it stands. The phone asks once, and a no is fine. */
export function useFindMe({
  near,
  no,
}: {
  readonly near?: () => void;
  readonly no?: (says: string) => void;
} = {}) {
  const go = useGo();
  const [, setArea] = useArea();
  const [state, setState] = useState<"idle" | "asks" | keyof typeof SAYS>("idle");
  const locate = async () => {
    setState("asks");
    const found = await findMe();
    if (found.kind === "refused" || found.kind === "failed") {
      setState(found.kind);
      no?.(SAYS[found.kind]);
      return;
    }
    setState("idle");
    if (found.kind === "near") {
      feel.done();
      setArea(found.area);
      near?.();
    } else {
      farAway.set({ far: found.far });
      go(paths.tooFar);
    }
  };
  return {
    locate: () => void locate(),
    busy: state === "asks",
    says: state === "refused" || state === "failed" ? SAYS[state] : null,
  };
}
