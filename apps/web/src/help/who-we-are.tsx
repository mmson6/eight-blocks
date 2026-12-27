import { Inline, P, Stack, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { visitor } from "../server/visitor";

/** Whom to write to. The law wants it on both pages, and people want it, too. */
export async function WhoWeAre() {
  const { company } = await visitor();
  return (
    <Stack gap={8} className="policy-part">
      <Title>Who we are</Title>
      <P size={17}>{company.address}.</P>
      <P size={17}>
        <Inline to={paths.help}>Write to us</Inline> and a person answers. Or call{" "}
        <Inline to={`tel:${company.phone}`}>{w.phoneNumber(company.phone)}</Inline>.
      </P>
    </Stack>
  );
}
