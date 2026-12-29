import { listNotices } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { useMe } from "@eightblocks/phone/me/me";
import { useKept } from "@eightblocks/phone/platform/kept-value";

/** How many notices came since somebody looked last. */
export function useNewNotices(): number {
  const { data } = useAsk(listNotices, {}, { keep: true, when: Boolean(useMe()), fresh: 60 });
  const [seen] = useKept<string | null>("seen_notices", null);
  return (data?.notices ?? []).filter((n) => seen === null || n.at > seen).length;
}
