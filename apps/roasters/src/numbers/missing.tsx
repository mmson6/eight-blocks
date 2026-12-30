import { getTypedWeek, getWeek, getWeekSoFar, saveTypedWeek } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { feel } from "@eightblocks/phone/platform/feel";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { View } from "react-native";
import { typeKey } from "../coffees/keys";
import { useLeave } from "../kit/beside";
import { Pane } from "../kit/pane";
import { Hint, Keys, Num } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { whole } from "./parts";

const ASKS = {
  counter: ["What did the counter take in?", "Your register’s sales report has it."],
  website: ["What did your website sell?", "The report of your store has it."],
  wholesale: ["What did you sell to cafés?", "What you sent in that week, paid or not."],
} as const;
type Place = keyof typeof ASKS;

/** One number that only the shop knows, typed on the way (6.6). */
export function MissingPage({ what = "", week = "" }: { readonly what?: string; readonly week?: string }) {
  const { shop } = useShop();
  const of = useAsk(getTypedWeek, { params: { shop }, query: week ? { week } : {} }, { fresh: 30 });
  const places = of.data?.places ?? [];
  const open = places.filter((p) => p.sells && p.cents === null && !p.fromFile);
  const asked = open.find((p) => p.place === what) ?? open[0] ?? places.find((p) => p.place === what);
  if (!of.data || !asked)
    return (
      <Pane title="Last week" leave="close" home={paths.numbers}>
        <Loaded of={of} needs="Last week">
          {() => <T k="body">Nothing is missing. Thank you.</T>}
        </Loaded>
      </Pane>
    );
  return (
    <Ask
      key={asked.place}
      place={asked.place}
      from={of.data.from}
      until={of.data.until}
      isLast={of.data.isLast}
      usual={asked.usual}
      others={open.length - 1}
    />
  );
}

function Ask({
  place,
  from,
  until,
  isLast,
  usual,
  others,
}: {
  readonly place: Place;
  readonly from: string;
  readonly until: string;
  readonly isLast: boolean;
  readonly usual: number | null;
  /** So many are still open after this one. */
  readonly others: number;
}) {
  const { shop } = useShop();
  const shape = useShape();
  const isPhone = shape === "phone";
  const scale = useScale();
  const { height } = useLook();
  const leave = useLeave(paths.week());
  const { busy, wrong, run } = usePress();
  const [text, setText, wasSent] = useTyped(`missing/${from}/${place}`, "");
  const [isOdd, setIsOdd] = useState(false);
  const [title, where] = ASKS[place];
  const cents = text ? Math.round(Number(text) * 100) : null;
  const save = () =>
    run(
      async () => {
        await ask(saveTypedWeek, {
          params: { shop, week: from },
          body: { places: { [place]: cents }, ...(isOdd ? { sure: true } : {}) },
        });
        wasSent();
        await renew(getTypedWeek, getWeek, getWeekSoFar);
        feel.done();
        say(others > 0 ? "Thank you. One more." : "Thank you. The week is complete.");
        if (others === 0) leave();
      },
      (error) => {
        if (error.code !== "are_you_sure") return null;
        setIsOdd(true);
        return usual === null
          ? "That is far from what is usual. Is it right? Then press once more."
          : `Usual is about ${whole(usual)}. Is this right? Then press once more.`;
      },
    );
  const button = (
    <Button large busy={busy} off={cents === null} onPress={() => void save()}>
      {isOdd ? "Yes, save it" : "Save"}
    </Button>
  );
  const keys = (
    <Box gap={14}>
      <Keys
        h={isPhone ? Math.min(62, height * 0.075) : shape === "wide" ? 84 * scale : 78}
        onReturn={() => (cents === null ? undefined : void save())}
        onKey={(key) => {
          setText(typeKey(text, key, 2));
          setIsOdd(false);
        }}
      />
      {isPhone ? null : button}
    </Box>
  );
  return (
    <Pane
      title={title}
      leave="close"
      home={paths.numbers}
      gap={12}
      tall
      wide
      {...(isPhone ? { footer: button } : { aside: keys })}
    >
      <T k="body" tone="soft">
        {`${isLast ? "Last week" : "The week of"} ${w.daysInFull(from, until)}, Monday to Sunday, without tax. ${where}`}
      </T>
      <View accessible accessibilityLabel={`${text || "0"} dollars`}>
        <Num size={isPhone ? 76 : 130 * scale}>{`$${text ? shown(text) : "0"}`}</Num>
      </View>
      {usual !== null ? <T tone="soft">{`Usual is about ${whole(usual)}.`}</T> : null}
      <Wrong>{wrong}</Wrong>
      {others > 0 ? (
        <Hint>{`After this ${others === 1 ? "one more is" : `${w.numberWord(others)} more are`} missing.`}</Hint>
      ) : null}
      {isPhone ? (
        <>
          <View style={{ flexGrow: 1 }} />
          {keys}
        </>
      ) : null}
    </Pane>
  );
}
/** "1462.5" → "1,462.5", as somebody reads it while they type. */
const shown = (text: string): string => {
  const [all = "", part] = text.split(".");
  return `${Number(all || 0).toLocaleString("en-US")}${part === undefined ? "" : `.${part}`}`;
};
