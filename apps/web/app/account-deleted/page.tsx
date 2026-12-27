import { ButtonLink, P, Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { BarePage } from "../../src/frames/site";
import { paths } from "../../src/paths";

export const metadata: Metadata = { title: "Your account is deleted", robots: { index: false } };

/** Where somebody lands after the last button of Web 4.7. The last email says the same (5.23). */
export default function Page() {
  return (
    <BarePage>
      <Stack gap={10}>
        <ToolTitle>Your account is deleted.</ToolTitle>
        <P size={17}>
          You can come back any time. One last email says what stays in our books, and for how long.
        </P>
      </Stack>
      <ButtonLink full look="second" to={paths.home}>
        To the first page
      </ButtonLink>
    </BarePage>
  );
}
