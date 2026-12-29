import { getTaste, home, saveTaste, type TasteAnswers } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Steps } from "@eightblocks/phone/kit/marks";
import { Page } from "@eightblocks/phone/kit/page";
import { Round } from "@eightblocks/phone/kit/round";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useMe } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { OwnBagName } from "../kit/own-bags";
import { BagTile, PhotoTile } from "../kit/tiles";
import { BREW_PHOTO, LASTS_PHOTO } from "../look/photos";
import { paths } from "../paths";
import { saysSomething, useTasteKept } from "./taste-kept";

const TASTE_LOOK: Readonly<
  Record<
    keyof typeof w.TASTE_ANSWERS,
    { readonly color: "peach" | "hazelnut" | "chocolate"; readonly bag: OwnBagName }
  >
> = {
  fruity_bright: { color: "peach", bag: "guji" },
  chocolate_nutty: { color: "hazelnut", bag: "brazil" },
  bold_dark: { color: "chocolate", bag: "house" },
};
const ASKS = ["What do you like in a cup?", "How do you make it?", "How long does a bag last you?"] as const;

/** Three questions, one on a page (App 1.8 to 1.10). Pressing an answer goes on, and "Skip" leaves them all. */
export function TasteScreen() {
  const go = useGo();
  const said = useLocalSearchParams<{ step: string; again?: string }>();
  const step = Number(said.step) || 1;
  const isAgain = said.again === "1";
  const finish = useFinish();
  const [taste, setTaste] = useTasteKept();
  const answer = (change: Partial<TasteAnswers>) => {
    const next = { ...taste, ...change };
    feel.tick();
    setTaste(next);
    if (step < 3) return go(paths.startTaste(step + 1, isAgain));
    if (isAgain) void finish.run(next);
    else go(paths.startMatches);
  };
  const skip = () => {
    if (isAgain) return step < 3 ? go(paths.startTaste(step + 1, true)) : void finish.run(taste);
    go(saysSomething(taste) && step > 1 ? paths.startMatches : paths.startNotices);
  };
  return (
    <Page
      home={isAgain ? paths.myTaste : paths.where}
      right={
        <Round words="Skip" label={isAgain ? "Skip this question" : "Skip the questions"} onPress={skip} />
      }
    >
      <Box gap={18}>
        <Steps at={step} of={3} />
        <T k="h1">{ASKS[step - 1]}</T>
      </Box>
      <Box gap={12} accessibilityRole="radiogroup">
        {step === 1
          ? entries(w.TASTE_ANSWERS).map(([key, [title, sub]]) => (
              <BagTile
                key={key}
                title={title}
                sub={sub}
                field={fieldOf(TASTE_LOOK[key].color)}
                bag={TASTE_LOOK[key].bag}
                on={taste.family === key}
                onPress={() => answer({ family: key })}
              />
            ))
          : step === 2
            ? entries(w.BREW_WAYS).map(([key, [title, sub]]) => (
                <PhotoTile
                  key={key}
                  title={title}
                  sub={sub}
                  photo={BREW_PHOTO[key]}
                  on={taste.brew === key}
                  onPress={() => answer({ brew: key })}
                />
              ))
            : LASTS.map(([days, title, sub]) => (
                <PhotoTile
                  key={days}
                  title={title}
                  sub={sub}
                  photo={LASTS_PHOTO[days]}
                  on={taste.bagLastsDays === days}
                  onPress={() => answer({ bagLastsDays: days })}
                />
              ))}
      </Box>
      <Wrong>{finish.wrong}</Wrong>
    </Page>
  );
}
/** "Answer the questions again" (App 8.8): the account gets the answers, and they are back at "My taste". */
function useFinish() {
  const router = useRouter();
  const me = useMe();
  const { wrong, run } = usePress();
  return {
    wrong,
    run: (answers: TasteAnswers) =>
      run(async () => {
        if (me) {
          await ask(saveTaste, { body: answers });
          await renew(getTaste, home);
        }
        router.dismissTo(paths.myTaste);
      }),
  };
}

const entries = <T extends object>(all: T) => Object.entries(all) as [keyof T, T[keyof T]][];
const LASTS = [
  [7, ...w.BAG_LASTS[7]],
  [14, ...w.BAG_LASTS[14]],
  [30, ...w.BAG_LASTS[30]],
] as const;
