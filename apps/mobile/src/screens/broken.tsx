import { Component, type ReactNode } from "react";
import { tellMistakeOfOurs } from "../api/mistakes";
import { Box } from "../kit/box";
import { TroubleCard } from "../kit/loaded";
import { useLook } from "../look/look";

/** Something in the app stopped where it should not. The page says so, we hear of it, and it begins again. */
export class Broken extends Component<{ readonly children: ReactNode }, { readonly error: unknown }> {
  override state = { error: null };
  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? "unknown" };
  }
  override componentDidCatch(error: unknown) {
    console.error(error);
    tellMistakeOfOurs(error);
  }
  override render() {
    return this.state.error === null ? (
      this.props.children
    ) : (
      <OurMistake again={() => this.setState({ error: null })} />
    );
  }
}

function OurMistake({ again }: { readonly again: () => void }) {
  const { c } = useLook();
  return (
    <Box flex spread="center" px={20} bg={c.page}>
      <TroubleCard trouble="ours" again={again} />
    </Box>
  );
}
