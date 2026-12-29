import { getRoaster } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { useHere } from "../me/visitor";

/** One roaster. The page, its schedule and its facts ask the same, so it is asked once. */
export function useRoaster(shop: string) {
  const here = useHere();
  return useAsk(
    getRoaster,
    { params: { shop }, query: here?.near ? { near: here.near } : {} },
    { keep: true },
  );
}

/** What the phone knows about a roaster already, and otherwise asks for once. For "16 min walk" beside something else. */
export const useRoasterNear = (shop: string) => useRoaster(shop).data;
