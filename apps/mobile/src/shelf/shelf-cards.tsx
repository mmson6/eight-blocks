import type { ShelfBag } from "@eightblocks/contracts";
import { Box } from "@eightblocks/phone/kit/box";
import { BagPicture, Thumb } from "@eightblocks/phone/kit/coffee";
import { BestBar } from "@eightblocks/phone/kit/marks";
import { Press } from "@eightblocks/phone/kit/press";
import { Card } from "@eightblocks/phone/kit/rows";
import { Section } from "@eightblocks/phone/kit/section";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { STRONG } from "@eightblocks/phone/look/type";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { paths } from "../paths";
import { ageLine, barOf, cupsWords, shortWords } from "./words";

/** A bag at home, as large as it deserves (App 6.1): how old it is, and how much is left. */
export function ShelfCard({ bag: b, today }: { readonly bag: ShelfBag; readonly today: string }) {
  const { text, large } = useLook();
  const field = fieldOf(b.look.color);
  const name = w.shortCoffee(b.name);
  return (
    <On field={field}>
      <Press
        feel="card"
        to={paths.shelfBag(b.id)}
        round={byOs(32, 28)}
        style={{
          minHeight: 248 * Math.min(text, 1.35),
          backgroundColor: field.field,
          overflow: "hidden",
        }}
      >
        {/* In large letters the name needs the whole width, so the bag stands beside the number. */}
        <View
          style={{
            position: "absolute",
            right: 14,
            ...(large ? { bottom: -16 } : { top: 18 }),
            opacity: b.state === "frozen" ? 0.5 : 1,
          }}
        >
          <BagPicture look={b.look} height={large ? 180 : 250} />
        </View>
        <Box
          spread="between"
          gap={18}
          p={20}
          style={{ flexGrow: 1, paddingVertical: 18, ...(large ? {} : { paddingRight: 172 }) }}
        >
          <Box gap={2}>
            <T k="card">{name}</T>
            <T k="small" tone="soft">
              {cupsWords(b)}
            </T>
          </Box>
          <Box gap={6} style={large ? { paddingRight: 118, minHeight: 150, justifyContent: "flex-end" } : {}}>
            <T k="dateLarge">{b.daysOld}</T>
            <T k="small" tone="soft" w={600}>
              {ageLine(b, today)}
            </T>
          </Box>
        </Box>
      </Press>
    </On>
  );
}

/** On the page of today: one line and the bar. */
export function ShelfLine({ bag: b, today }: { readonly bag: ShelfBag; readonly today: string }) {
  const { large } = useLook();
  const says = shortWords(b, today);
  const day = <T k="small" w={600}>{`Day ${b.daysOld}`}</T>;
  return (
    <Press feel="card" to={paths.shelfBag(b.id)} round={byOs(28, 22)}>
      <Card p={16}>
        <Box row gap={14}>
          <Thumb look={b.look} size={56} />
          <Box flex gap={1}>
            <T k="row" w={STRONG}>
              {b.name}
            </T>
            <T k="small" tone="soft">
              {says}
            </T>
            {large ? day : null}
          </Box>
          {large ? null : day}
        </Box>
        <Box pt={12} aria-hidden>
          <BestBar {...barOf(b, today)} thick />
        </Box>
      </Card>
    </Press>
  );
}

/** "On your shelf", on the page of today. Three at most: the rest is one tap away. */
export function OnYourShelf({ bags, today }: { readonly bags: readonly ShelfBag[]; readonly today: string }) {
  const open = bags.filter((b) => b.state === "open");
  if (open.length === 0) return null;
  return (
    <Section title="On your shelf" all={paths.shelf}>
      <Box gap={10}>
        {open.slice(0, 3).map((b) => (
          <ShelfLine key={b.id} bag={b} today={today} />
        ))}
      </Box>
    </Section>
  );
}
