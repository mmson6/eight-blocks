import type { SourceNow } from "@eightblocks/contracts";
import { State } from "@eightblocks/ui";

/** How it stands with a store, a register or a bank that is read by itself (Web 18.6). “Live” only if everything has come in. */
export function SourceState({ source: s }: { readonly source: SourceNow }) {
  if (s.trouble) return <State tone="look">{s.trouble.why === "silent" ? "No answer" : "Stopped"}</State>;
  return s.isReading ? <State>Reading</State> : <State tone="good">Live</State>;
}
