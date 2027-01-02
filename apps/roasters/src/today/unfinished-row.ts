import { useKept } from "@eightblocks/phone/platform/kept-value";
import { useUnfinished } from "@eightblocks/phone/platform/typed";
import type { CountDraft } from "../coffees/count";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import type { DayRow } from "./matters";
import { unfinishedOf } from "./unfinished";

/** Somebody was called away in the middle of a page: a line leads back to it (rule 19). */
export function useUnfinishedRow(): readonly DayRow[] {
  const { work } = useShop();
  const [count] = useKept<CountDraft | null>("green_count", null);
  const typed = unfinishedOf(useUnfinished());
  const isCounting = count?.on === work.today && Object.keys(count.typed).length > 0;
  const found =
    typed ?? (isCounting ? { says: "The green coffee is not counted to the end", to: paths.count } : null);
  return found
    ? [
        {
          key: "unfinished",
          icon: "undo",
          shade: "amber",
          title: "Go on where you were",
          sub: found.says,
          to: found.to,
        },
      ]
    : [];
}
