import { useFocusEffect } from "expo-router";
import {
  Component,
  type ComponentType,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { tellMistakeOfOurs } from "../api/mistakes";
import { askAnew, askForWhatIsOld } from "../api/query";
import { atMost } from "../api/within";
import { Box } from "../kit/box";
import { TroubleCard } from "../kit/loaded";
import { useLook } from "../look/look";

interface Around {
  readonly children: ReactNode;
  /** It lies over everything else, so it also has to say how somebody gets on. */
  readonly alone?: boolean;
}

/**
 * Something in the app stopped where it should not. The page says so, we hear of it, and it begins again. Each page has a net of its own, so all
 * others go on: a shop hands over its coffee also while one of its lists is broken.
 */
export class Broken extends Component<Around, { readonly error: unknown }> {
  override state = { error: null };
  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? "unknown" };
  }
  override componentDidCatch(error: unknown) {
    console.error(error);
    tellMistakeOfOurs(error);
  }
  readonly again = () => this.setState({ error: null });
  override render() {
    return this.state.error === null ? (
      this.props.children
    ) : (
      <OurMistake alone={this.props.alone ?? false} again={this.again} />
    );
  }
}

/**
 * A tab stays as it was while somebody looks at another one, or at a page on top of it, and what stands on it gets old. Whoever comes back sees how
 * it is now.
 */
function useNewOnReturn(): void {
  const wasHere = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (wasHere.current) void askForWhatIsOld();
      wasHere.current = true;
    }, []),
  );
}

/** The page of a tab. When it stops, the tabs below it still lead to all others. */
export const inATab = (Page: ComponentType) =>
  function OneTab() {
    useNewOnReturn();
    return (
      <Broken>
        <Page />
      </Broken>
    );
  };

/** So long it waits before it tries again by itself. In front of a tablet on the wall stands nobody who would press. */
const AGAIN_AFTER = 60_000;
/** Without a signal nothing new comes. Then it begins again with what it has. */
const PATIENCE = 10_000;

function OurMistake({ alone, again }: { readonly alone: boolean; readonly again: () => void }) {
  const { c } = useLook();
  const [busy, setBusy] = useState(false);
  // Perhaps it was an answer of ours that broke it. The one that lies on the phone would break it again.
  const anew = useCallback(async () => {
    setBusy(true);
    await atMost(PATIENCE, askAnew);
    again();
  }, [again]);
  useEffect(() => {
    const timer = setTimeout(() => void anew(), AGAIN_AFTER);
    return () => clearTimeout(timer);
  }, [anew]);
  return (
    <Box flex spread="center" px={20} bg={c.page} style={{ minHeight: 360 }}>
      <TroubleCard trouble="ours" again={() => void anew()} busy={busy} alone={alone} />
    </Box>
  );
}
