import { type ReactNode, useEffect, useState } from "react";
import { View } from "react-native";
import { useLook } from "../look/look";
import { isIphone } from "../look/os";
import { useIsLocked } from "../me/lock";
import { Glass } from "../platform/glass";
import { OwnWindow } from "../platform/own-window";
import { Box } from "./box";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { T } from "./text";

export interface MenuItem {
  readonly name: string;
  readonly icon?: IconName;
  readonly on?: boolean;
  readonly danger?: boolean;
  /** A line above it. */
  readonly apart?: boolean;
  readonly run: () => void;
}
interface Opened {
  readonly items: readonly MenuItem[];
  /** Below this corner of what was pressed. */
  readonly at?: { readonly x: number; readonly y: number };
  /** What was held, larger, above the menu. */
  readonly picture?: ReactNode;
}

let open: ((menu: Opened) => void) | null = null;
/** From a page. A sheet of an iPhone would lie above it: there a row unfolds (`Unfold`). */
export const openMenu = (menu: Opened): void => open?.(menu);

export const MENU_WIDTH = 252;

/** Stands once above the pages. A menu opens at what was pressed, or below a larger picture of what was held. */
export function MenuHost() {
  const { c, width, height, dark } = useLook();
  const isLocked = useIsLocked();
  const [menu, setMenu] = useState<Opened | null>(null);
  useEffect(() => {
    open = setMenu;
    return () => {
      open = null;
    };
  }, []);
  if (!menu || isLocked) return null;
  const close = () => setMenu(null);

  const { at, picture, items } = menu;
  const list = (
    <Glass
      role="menu"
      style={{
        width: picture ? 300 : MENU_WIDTH,
        borderRadius: isIphone ? 30 : 18,
        padding: isIphone ? 10 : 8,
        backgroundColor: c.menu,
      }}
    >
      {items.map(({ name, icon, on, danger, apart, run }) => (
        <View key={name}>
          {apart ? (
            <View style={{ height: 1, backgroundColor: c.line, marginVertical: 6, marginHorizontal: 14 }} />
          ) : null}
          <Press
            role="menuitem"
            feel="row"
            round={isIphone ? 20 : 12}
            on={on}
            onPress={() => {
              close();
              run();
            }}
            style={{
              minHeight: isIphone ? 44 : 48,
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
              paddingHorizontal: 14,
            }}
          >
            {icon || on !== undefined ? (
              <Box w={22}>
                {icon ? (
                  <Icon name={icon} size={22} color={danger ? c.danger : c.ink} />
                ) : on ? (
                  <Icon name="check" size={20} color={c.ink} stroke={2.3} />
                ) : null}
              </Box>
            ) : null}
            <T k="row" tone={danger ? "danger" : "ink"} flex>
              {name}
            </T>
          </Press>
        </View>
      ))}
    </Glass>
  );
  return (
    <OwnWindow close={close}>
      <View style={{ position: "absolute", inset: 0 }} accessibilityViewIsModal testID="layer">
        <Press
          label="Close the menu"
          onPress={close}
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: picture ? (dark ? "rgba(0,0,0,0.6)" : "rgba(120,118,112,0.55)") : "transparent",
          }}
        >
          {null}
        </Press>
        {picture ? (
          <Box flex at="center" spread="center" gap={16} pointerEvents="box-none">
            <View pointerEvents="none">{picture}</View>
            {list}
          </Box>
        ) : (
          <View
            pointerEvents="box-none"
            style={{
              position: "absolute",
              left: Math.max(12, Math.min(at?.x ?? 0, width - MENU_WIDTH - 12)),
              top: Math.min(at?.y ?? 0, height - items.length * 48 - 60),
            }}
          >
            {list}
          </View>
        )}
      </View>
    </OwnWindow>
  );
}
