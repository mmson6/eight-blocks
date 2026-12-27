"use client";

import { setTasteFromOrders, type TastePage } from "@eightblocks/contracts";
import { ButtonLink, P, SmallTitle, Stack, Toggle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** What we think somebody likes, how we know, and how to change it (Web 4.3, App 8.8 and 8.22). */
export function YourTaste({ taste: t }: { readonly taste: TastePage }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const { brew, family, bagLastsDays } = t.answers;
  const nothing = !brew && !family && !bagLastsDays;
  const says = [
    t.taste && `${w.TASTE_ANSWERS[t.taste.family][0]}, ${w.TASTE_FROM[t.taste.from]}.`,
    brew &&
      `You make ${brew === "pour_over" ? "pour-over or drip coffee" : brew === "french_press" ? "coffee in a French press" : w.BREW_WAYS[brew][0].toLowerCase()}.`,
    bagLastsDays && `A bag lasts you ${w.bagLasts(bagLastsDays)}.`,
  ].filter(Boolean);
  return (
    <Stack gap={12} as="section" aria-label="Your taste">
      <SmallTitle>Your taste</SmallTitle>
      <P size={16}>
        {says.length > 0
          ? says.join(" ")
          : "Answer three questions, and the coffees you like come first. We also tell you before a bag runs out."}
      </P>
      <Toggle
        label="Learn from what I buy"
        sub="Your last bags count, too. Nobody else sees this."
        on={t.fromOrders}
        disabled={busy}
        onChange={(on) =>
          void run(async () => {
            await askApi(setTasteFromOrders, { body: { on } });
            router.refresh();
          })
        }
      />
      <Wrong>{wrong}</Wrong>
      <div>
        <ButtonLink look="second" small to={paths.taste()}>
          {nothing ? "Answer three questions" : "Change my answers"}
        </ButtonLink>
      </div>
    </Stack>
  );
}
