import { Field, Fields } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import { useSlow } from "@eightblocks/phone/platform/slow";
import { useState } from "react";
import { areaOf, useAreas } from "../area/find";
import { farAway } from "../area/too-far";
import { useArea, useHere } from "../me/visitor";
import { paths } from "../paths";

/** "Your neighborhood" (App 1.7), for whoever would rather say it. */
export function TypeAreaScreen() {
  const go = useGo();
  const here = useHere();
  const [, setArea] = useArea();
  const [typed, setTyped] = useState("");
  const words = useSlow(typed);
  const page = useAreas(here?.market, words);
  const isAsked = words.trim().length > 1;
  return (
    <Page title="Your neighborhood" home={paths.where}>
      <Fields>
        <Field
          name="Area"
          maxLength={60}
          value={typed}
          onChange={setTyped}
          placeholder="Neighborhood or ZIP"
          autoFocus
          autoComplete="postal-code"
          autoCorrect={false}
        />
      </Fields>
      {isAsked ? (
        <Loaded of={page}>
          {({ areas, far, market }) => (
            <>
              <Rows>
                {areas.slice(0, 12).map((a) => (
                  <Row
                    key={a.slug}
                    icon="pin"
                    title={a.name}
                    sub={[a.zips[0], a.town].filter(Boolean).join(", ")}
                    onPress={() => {
                      feel.tick();
                      setArea(areaOf(market.slug, a));
                      go(paths.startTaste(1));
                    }}
                  />
                ))}
                {far ? (
                  <Row
                    icon="pin"
                    sign="gray"
                    title={far.name}
                    sub={`${Math.round(far.miles)} miles from ${market.name}`}
                    onPress={() => {
                      farAway.set({ far: { ...far, city: market.name, market: market.slug } });
                      go(paths.tooFar);
                    }}
                  />
                ) : null}
              </Rows>
              {/* As long as the next answer is on its way, the last one was about other words. */}
              {areas.length === 0 && !far && !page.isPlaceholderData ? (
                <T tone="soft">{`We do not know “${words.trim()}”. Try a ZIP code or another name.`}</T>
              ) : null}
            </>
          )}
        </Loaded>
      ) : null}
    </Page>
  );
}
