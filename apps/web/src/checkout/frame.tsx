import { ToolTitle, Wrap } from "@eightblocks/ui";
import type { ComponentProps, ReactNode } from "react";
import { Footer, Logo } from "../frames/site";

/** The frame of a checkout. Nothing on it leads away from paying (Web 2.3). */
export const CheckoutFrame = ({
  title,
  back,
  market,
  children,
}: {
  readonly title: string;
  readonly back: { readonly label: string; readonly to: string };
  readonly market: ComponentProps<typeof Footer>["market"];
  readonly children: ReactNode;
}) => (
  <>
    <header className="checkout-head">
      <Wrap max={1080}>
        <div className="row row--between" style={{ minHeight: 64 }}>
          <Logo />
          <a className="link" href={back.to}>
            {back.label}
          </a>
        </div>
      </Wrap>
    </header>
    <main id="main" className="checkout-main">
      <Wrap max={1080}>
        <ToolTitle>{title}</ToolTitle>
        {children}
      </Wrap>
    </main>
    <Footer market={market} />
  </>
);
