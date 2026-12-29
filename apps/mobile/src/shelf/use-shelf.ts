import {
  changeOnShelf,
  getShelf,
  home,
  type InputOf,
  listNotes,
  type ShelfBag,
} from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { say } from "@eightblocks/phone/kit/say";
import { useMe } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";

/** The coffee at home. It stays on the phone, like everything that somebody needs while they make coffee. */
export function useShelf() {
  const me = useMe();
  return useAsk(getShelf, {}, { keep: true, when: Boolean(me), fresh: 60 });
}

/** Something on it is different. The first page says when the coffee runs out, so it is asked again, too. */
export const renewShelf = (): Promise<unknown> => renew(getShelf, home, listNotes);

type Change = InputOf<typeof changeOnShelf>["body"];
export const changeBagAtHome = (id: string, body: Change): Promise<unknown> =>
  ask(changeOnShelf, { params: { id }, body });

const SAID = {
  finished: "Finished",
  frozen: "In the freezer. It stays as fresh as it is",
  given_away: "Given away",
  taken_off: "Taken off your shelf",
  open: "Back on your shelf",
} as const;

/** "Finished it", "I froze it", "Gave it away", "Take it off" (App 6.5). Each of them can be taken back. */
export function useMoveBag() {
  const press = usePress();
  const move = async (
    bag: Pick<ShelfBag, "id" | "look" | "state">,
    to: keyof typeof SAID,
  ): Promise<boolean> => {
    const isDone = await press.run(async () => {
      await changeBagAtHome(bag.id, { state: to });
      await renewShelf();
    });
    if (!isDone) return false;
    feel.done();
    say({
      text: SAID[to],
      look: bag.look,
      action: {
        name: "Undo",
        run: () =>
          void changeBagAtHome(bag.id, { state: bag.state })
            .then(renewShelf)
            .catch(() => say("That did not work. Please try again")),
      },
    });
    return true;
  };
  return { ...press, move };
}
