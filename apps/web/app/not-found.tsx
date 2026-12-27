import { ButtonLink, P, Stack, ToolTitle } from "@eightblocks/ui";
import { SitePage } from "../src/frames/site";
import { paths } from "../src/paths";
import { visitor } from "../src/server/visitor";

/** Nothing here (Web 11.4). The same page for something that belongs to somebody else. */
export default async function NotFoundPage() {
  const { market } = await visitor();
  return (
    <SitePage max={620}>
      <Stack gap={24}>
        <Stack gap={12}>
          <ToolTitle>There is no page here.</ToolTitle>
          <P size={17}>The address may have a typo, or the page moved. Your bag and your orders are safe.</P>
        </Stack>
        <div className="row row--wrap" style={{ gap: 12 }}>
          <ButtonLink to={paths.coffees(market.slug)} full="phone">
            See all coffee
          </ButtonLink>
          <ButtonLink to={paths.orders} look="second" full="phone">
            My orders
          </ButtonLink>
        </div>
      </Stack>
    </SitePage>
  );
}
