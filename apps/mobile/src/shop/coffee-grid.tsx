import type { CoffeeCard as Card } from "@eightblocks/contracts";
import { Box } from "@eightblocks/phone/kit/box";
import { BagPicture, CoffeeCard } from "@eightblocks/phone/kit/coffee";
import { openMenu } from "@eightblocks/phone/kit/menu";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { useCoffeeMenu } from "./coffee-menu";
import { stateOf } from "./words";

/** The same card in a strip and in a list. Holding it opens what one can do with this coffee. */
export function OneCoffee({
  coffee: c,
  today,
  width,
  onMenu = false,
}: {
  readonly coffee: Card;
  readonly today: string;
  readonly width?: number;
  /** On the page of its roaster: what it tastes of stands there, and not who makes it. */
  readonly onMenu?: boolean;
}) {
  const menu = useCoffeeMenu();
  return (
    <CoffeeCard
      name={c.name}
      look={c.look}
      price={w.price(c.priceCents)}
      sub={onMenu ? w.sentence(c.notes.join(", ")) : c.shop.name}
      state={stateOf(c, today)}
      isReady={c.ready !== null}
      to={paths.coffee(c.shop.slug, c.slug)}
      onHold={() => openMenu({ items: menu(c), picture: <Held coffee={c} today={today} /> })}
      {...(width ? { width } : {})}
    />
  );
}

/** Two in a row, more on a tablet. */
export function CoffeeGrid({
  coffees,
  today,
  onMenu = false,
}: {
  readonly coffees: readonly Card[];
  readonly today: string;
  readonly onMenu?: boolean;
}) {
  const { large, wide } = useLook();
  const cols = large && !wide ? 1 : wide ? 4 : 2;
  const rows = Array.from({ length: Math.ceil(coffees.length / cols) }, (_, i) =>
    coffees.slice(i * cols, (i + 1) * cols),
  );
  return (
    <Box gap={20}>
      {rows.map((row) => (
        <Box key={row.map((c) => c.id).join()} row gap={12} at="start">
          {row.map((c) => (
            <OneCoffee key={c.id} coffee={c} today={today} onMenu={onMenu} />
          ))}
          {Array.from({ length: cols - row.length }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: empty places have nothing else
            <Box key={i} flex />
          ))}
        </Box>
      ))}
    </Box>
  );
}

function Held({ coffee: c, today }: { readonly coffee: Card; readonly today: string }) {
  const field = fieldOf(c.look.color);
  return (
    <On field={field}>
      <Box w={300} h={380} round={byOs(34, 28)} bg={field.field} style={{ overflow: "hidden" }}>
        <Box style={{ position: "absolute", left: 0, right: 0, bottom: -34, alignItems: "center" }}>
          <BagPicture look={c.look} height={300} />
        </Box>
        <Box p={20} gap={2}>
          <T k="small" tone="soft" w={600}>
            {[stateOf(c, today), w.price(c.priceCents)].filter(Boolean).join(", ")}
          </T>
          <T k="heroSmall">{c.name}</T>
        </Box>
      </Box>
    </On>
  );
}
