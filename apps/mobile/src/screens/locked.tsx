import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { AppState, View } from "react-native";
import { FullWindowOverlay } from "react-native-screens";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { Logo } from "../kit/logo";
import { byOs, isBrowser, isIphone } from "../look/os";
import { lock, useLocksApp } from "../me/lock";
import { isMe, ownWay } from "../platform/its-me";

/** Whoever comes back within a minute was only looking at something else. */
const AWAY = 60_000;

/** "Ask for Face ID to open" (App 8.21): nothing of the app is seen before, also not in the list of open apps. */
export function LockHost() {
  const [locks] = useLocksApp();
  return locks ? <Lock /> : null;
}

function Lock() {
  const { isOpen } = lock.useNow();
  const [isAway, setAway] = useState(false);
  const [way, setWay] = useState<string | null>(null);
  const since = useRef<number | null>(null);
  const isAsking = useRef(false);
  const open = useCallback(async () => {
    if (isAsking.current) return;
    isAsking.current = true;
    try {
      const how = await ownWay();
      setWay(how);
      // They took the code off their phone. Then there is nothing to ask for.
      if (how === null || (await isMe("To open the app"))) lock.set({ isOpen: true });
    } finally {
      isAsking.current = false;
    }
  }, []);
  useEffect(() => {
    if (!lock.now().isOpen) void open();
    const listener = AppState.addEventListener("change", (state) => {
      // The question of the phone lies over the app, too.
      if (isAsking.current) return;
      if (state !== "active") {
        since.current ??= Date.now();
        return setAway(true);
      }
      setAway(false);
      const isLong = since.current !== null && Date.now() - since.current > AWAY;
      since.current = null;
      if (!isLong) return;
      lock.set({ isOpen: false });
      void open();
    });
    return () => listener.remove();
  }, [open]);
  if (isOpen && !isAway) return null;
  return (
    <Over>
      <View
        accessibilityViewIsModal
        testID="layer"
        style={{
          position: "absolute",
          inset: 0,
          backgroundColor: "#2F6FB5",
          alignItems: "center",
          justifyContent: "center",
          padding: 32,
        }}
      >
        <Logo height={44} cup="#FFFFFF" name="#FFFFFF" />
        {isOpen ? null : (
          <Box style={{ position: "absolute", left: 24, right: 24, bottom: byOs(56, 40) }}>
            <Button kind="white" onPress={() => void open()}>
              {way ? `Open with ${way}` : "Open"}
            </Button>
          </Box>
        )}
      </View>
    </Over>
  );
}

/** Over the sheets of an iPhone, too. */
const Over = ({ children }: { readonly children: ReactNode }) =>
  isIphone && !isBrowser ? <FullWindowOverlay>{children}</FullWindowOverlay> : children;

/** What lies under the lock is not read out either. An iPhone knows it from the lock, an Android phone wants to hear it from the pages. */
export function UnderLock({ children }: { readonly children: ReactNode }) {
  const [locks] = useLocksApp();
  const { isOpen } = lock.useNow();
  return (
    <View style={{ flex: 1 }} importantForAccessibility={locks && !isOpen ? "no-hide-descendants" : "auto"}>
      {children}
    </View>
  );
}
