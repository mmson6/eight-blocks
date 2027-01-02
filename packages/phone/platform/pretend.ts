import { AppState } from "react-native";
import { SITE } from "../api/site";
import { setAhead } from "./now";

/** A phone that talks to `pnpm demo`: it is as late here as it is there, a moment after somebody has moved that clock at the desk. */
export function followItsClock(): void {
  const look = async () => {
    const answer = await fetch(`${SITE}/test/given/clock`, { method: "POST", body: "{}" });
    const { now } = (await answer.json()) as { readonly now: string };
    setAhead(Date.parse(now) - Date.now());
  };
  const again = () => {
    if (AppState.currentState === "active") look().catch(() => undefined);
  };
  look().catch(() => undefined);
  AppState.addEventListener("change", again);
  setInterval(again, 5000);
}
