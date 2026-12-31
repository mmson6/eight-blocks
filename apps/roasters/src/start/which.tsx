import { Box } from "@eightblocks/phone/kit/box";
import { NeedsItOnce } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useWho } from "@eightblocks/phone/me/me";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import * as w from "@eightblocks/words";
import { colorAt } from "../kit/face";
import { paths } from "../paths";
import { initials } from "../settings/initials";
import { workFor } from "../shop/whose";
import { StartFrame } from "./frame";
import { useGoOn } from "./go-in";

const SEES = {
  owner: "You are the owner",
  manager: "You are a manager",
  staff: "You work there",
  accountant: "You see the numbers",
} as const;

/** Somebody works for several shops (1.3). They change it at any time, behind the name of the shop. */
export function WhichPage() {
  const who = useWho();
  const me = who.data?.me;
  const goOn = useGoOn();
  const [now] = useKept<string | null>("shop", null);
  const shops = me?.shops ?? [];
  const isChange = shops.some((s) => s.slug === now);
  return (
    <StartFrame
      words="Your roastery, on the counter."
      title="Which shop?"
      sub="You can change it at any time, with its name on top."
      {...(isChange ? { back: paths.today } : {})}
    >
      {me === undefined ? <NeedsItOnce of={who} /> : null}
      <Rows inset={74}>
        {shops.map((s, i) => (
          <Row
            key={s.slug}
            strong
            title={s.name}
            sub={SEES[s.role]}
            picture={
              <Box w={46} h={46} round={14} bg={colorAt(i + 4)} at="center" spread="center" aria-hidden>
                <T w={700} color="#FFFFFF" maxFontSizeMultiplier={1}>
                  {initials(w.shortShop(s.name))}
                </T>
              </Box>
            }
            onPress={() => {
              workFor(s.slug);
              goOn(paths.today);
            }}
          />
        ))}
      </Rows>
    </StartFrame>
  );
}
