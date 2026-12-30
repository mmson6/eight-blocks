import * as Network from "expo-network";
import { isIphone } from "../look/os";

/** With this address every iPhone looks by itself whether a Wi-Fi leads anywhere. It says one word, and learns nothing about us. */
const APPLE_SAYS = "https://captive.apple.com/hotspot-detect.html";
const PATIENCE = 6_000;

/**
 * Whether the internet works at all. Only asked while our own server is silent, so that nobody reads "It is us" when the router in the shop is
 * off. An Android device tries every Wi-Fi out by itself. An iPhone only knows that there is one.
 */
export async function internetWorks(): Promise<boolean> {
  const now = await Network.getNetworkStateAsync().catch(() => null);
  if (now?.isConnected === false || now?.isInternetReachable === false) return false;
  if (!isIphone) return true;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), PATIENCE);
  try {
    const answer = await fetch(APPLE_SAYS, { signal: stop.signal, cache: "no-store", credentials: "omit" });
    return answer.ok && (await answer.text()).includes("Success");
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
