import { ButtonLink, P, Row, Stack } from "@eightblocks/ui";
import { paths } from "../paths";

/** A page of the numbers that has nothing to show yet. It says what it needs, and never draws a guess. */
export const Nothing = ({
  shop,
  text,
  to = "review/week",
  button = "Type last week",
  second,
}: {
  readonly shop: string;
  readonly text: string;
  readonly to?: string;
  readonly button?: string;
  readonly second?: { readonly to: string; readonly button: string };
}) => (
  <Stack gap={20}>
    <P style={{ maxWidth: 640 }}>{text}</P>
    <Row gap={10} wrap>
      <ButtonLink to={paths.shop(shop, to)}>{button}</ButtonLink>
      {second ? (
        <ButtonLink look="second" to={paths.shop(shop, second.to)}>
          {second.button}
        </ButtonLink>
      ) : null}
    </Row>
  </Stack>
);
