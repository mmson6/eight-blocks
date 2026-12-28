import type { ShelfBag } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { Box } from "../kit/box";
import { BagPicture, Thumb } from "../kit/coffee";
import { BestBar } from "../kit/marks";
import { Press } from "../kit/press";
import { Card } from "../kit/rows";
import { Section } from "../kit/section";
import { On, T } from "../kit/text";
import { fieldOf } from "../look/colors";
import { useLook } from "../look/look";
import { byOs } from "../look/os";
import { STRONG } from "../look/type";
import { paths } from "../paths";
import { ageLine, barOf, cupsWords, shortWords } from "./words";

/** A bag at home, as large as it deserves (App 6.1): how old it is, and how much is left. */
export function ShelfCard({ bag: b, today }: { readonly bag: ShelfBag; readonly today: string }) {
  const { text } = useLook();
  const field = fieldOf(b.look.color);
  const name = w.shortCoffee(b.name);
  return (
    <On field={field}>
      <Press
        feel="card"
        to={paths.shelfBag(b.id)}
        round={byOs(32, 28)}
        label={`${name}, ${b.daysOld} ${ageLine(b, today)}. ${cupsWords(b)}`}
        style={{
          minHeight: 248 * Math.min(text, 1.35),
          backgroundColor: field.field,
          overflow: "hidden",
        }}
      >
        <View style={{ position: "absolute", right: 14, top: 18, opacity: b.state === "frozen" ? 0.5 : 1 }}>
          <BagPicture look={b.look} height={250} />
        </View>
        <Box flex spread="between" gap={18} p={20} style={{ paddingVertical: 18, paddingRight: 172 }}>
          <Box gap={2}>
            <T k="card">{name}</T>
            <T k="small" tone="soft">
              {cupsWords(b)}
            </T>
          </Box>
          <Box gap={6}>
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
  const says = shortWords(b, today);
  return (
    <Press
      feel="card"
      to={paths.shelfBag(b.id)}
      round={byOs(28, 22)}
      label={`${b.name}, day ${b.daysOld}. ${says}`}
    >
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
          </Box>
          <T k="small" w={600}>{`Day ${b.daysOld}`}</T>
        </Box>
        <Box pt={12}>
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
