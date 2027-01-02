import { useGo } from "@eightblocks/phone/kit/go";
import { type MenuItem, openMenu } from "@eightblocks/phone/kit/menu";
import { Chip, Chips } from "@eightblocks/phone/kit/pick";
import * as w from "@eightblocks/words";
import { useRef } from "react";
import { type HostInstance, View } from "react-native";
import { paths } from "../paths";

export interface Filter {
  readonly when?: "ready" | "week" | undefined;
  readonly taste?: "fruity_bright" | "chocolate_nutty" | "bold_dark" | undefined;
  readonly miles?: number | undefined;
  readonly decaf?: "1" | undefined;
}

const TASTES = ["fruity_bright", "chocolate_nutty", "bold_dark"] as const;
/** On the button there is room for one word. */
const SHORT = { fruity_bright: "Fruity", chocolate_nutty: "Chocolate", bold_dark: "Bold" } as const;
const MILES = [2, 5, 10, 25] as const;

/** The buttons above the coffees. On the shop they open a list, on a list they change it. */
export function Filters({
  now = {},
  onChange,
}: {
  readonly now?: Filter;
  readonly onChange?: (next: Filter) => void;
}) {
  const go = useGo();
  const change = (next: Filter) =>
    onChange
      ? onChange(next)
      : go(
          paths.coffees({
            ...(next.when ? { when: next.when } : {}),
            ...(next.taste ? { taste: next.taste } : {}),
            ...(next.miles ? { miles: next.miles } : {}),
            ...(next.decaf ? { decaf: next.decaf } : {}),
          }),
        );
  const taste = useRef<HostInstance>(null);
  const miles = useRef<HostInstance>(null);
  const below = (of: React.RefObject<HostInstance | null>, items: readonly MenuItem[]) =>
    of.current?.measureInWindow((x, y, _w, h) => openMenu({ items, at: { x, y: y + h + 8 } }));

  return (
    <Chips>
      <Chip
        on={now.when === "ready"}
        onPress={() => change({ ...now, when: now.when === "ready" ? undefined : "ready" })}
      >
        Ready now
      </Chip>
      <Chip
        on={now.when === "week"}
        onPress={() => change({ ...now, when: now.when === "week" ? undefined : "week" })}
      >
        This week
      </Chip>
      <View ref={taste} collapsable={false}>
        <Chip
          opens
          on={now.taste !== undefined || now.decaf !== undefined}
          onPress={() =>
            below(taste, [
              {
                name: "Any taste",
                on: !now.taste && !now.decaf,
                run: () => change({ ...now, taste: undefined, decaf: undefined }),
              },
              ...TASTES.map((t, i) => ({
                name: w.taste(t),
                on: now.taste === t,
                apart: i === 0,
                run: () => change({ ...now, taste: t }),
              })),
              {
                name: "Decaf only",
                on: now.decaf === "1",
                apart: true,
                run: () => change({ ...now, decaf: "1" }),
              },
            ])
          }
        >
          {now.taste ? SHORT[now.taste] : now.decaf ? "Decaf" : "Taste"}
        </Chip>
      </View>
      <View ref={miles} collapsable={false}>
        <Chip
          opens
          on={now.miles !== undefined}
          onPress={() =>
            below(miles, [
              { name: "Any distance", on: !now.miles, run: () => change({ ...now, miles: undefined }) },
              ...MILES.map((m, i) => ({
                name: `${m} miles`,
                on: now.miles === m,
                apart: i === 0,
                run: () => change({ ...now, miles: m }),
              })),
            ])
          }
        >
          {now.miles ? `${now.miles} miles` : "Distance"}
        </Chip>
      </View>
    </Chips>
  );
}
