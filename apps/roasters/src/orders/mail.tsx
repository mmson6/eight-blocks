import { type AnswerOf, listBoxes, setShopHabits } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { Unfold } from "@eightblocks/phone/kit/unfold";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { ClockStep } from "../kit/clock-step";
import { Tile } from "../kit/parts";
import { useShop } from "../shop/shop";

type Boxes = AnswerOf<typeof listBoxes>;
const QUARTER = 15;
const [FIRST, LAST] = [6 * 60, 21 * 60];
/** Where the question begins, if nobody has answered it yet. */
const USUAL = 13 * 60 + 30;

/**
 * When the mail comes: its day stands on the labels, and an hour before it we ask for the boxes that have none. Only the shop knows the hour, so
 * the list asks for it once, and a tap changes it (3.10).
 */
export function MailRow({ mail, collect }: Pick<Boxes, "mail" | "collect">) {
  const { shop, work } = useShop();
  const [isOpen, setIsOpen] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const { busy, wrong, run } = usePress();
  const at = picked ?? mail.at ?? USUAL;
  const save = () =>
    run(async () => {
      await ask(setShopHabits, { params: { shop }, body: { mailComesAt: at } });
      await renew(listBoxes);
      say(`The mail comes at ${w.clock(at)}.`);
      setIsOpen(false);
      setPicked(null);
    });
  const collects = collect
    ? `USPS collects ${w.count(collect.boxes, "box", "boxes")} ${w.when(collect.on, work.today)}`
    : null;
  return (
    <Rows inset={62}>
      <Unfold
        title={
          mail.at === null
            ? "When does the mail usually come?"
            : `The mail comes ${w.when(mail.on, work.today)} at ${w.clock(mail.at)}`
        }
        sub={
          collects ?? (mail.at === null ? "We remind you an hour before it" : "Give the boxes to the carrier")
        }
        picture={<Tile icon="truck" shade={mail.at === null ? "amber" : "gray"} />}
        isOpen={isOpen}
        onPress={() => setIsOpen(!isOpen)}
      >
        <Box gap={12} pt={4}>
          <ClockStep
            at={at}
            first={FIRST}
            last={LAST}
            step={QUARTER}
            says="It usually comes at"
            onChange={setPicked}
          />
          <T k="small" tone="soft">
            An hour before, we tell you if a box has no label yet. A label that you print after it carries the
            day of the next mail.
          </T>
          <Wrong>{wrong}</Wrong>
          <Button kind="soft" busy={busy} onPress={save}>
            Save
          </Button>
        </Box>
      </Unfold>
    </Rows>
  );
}
