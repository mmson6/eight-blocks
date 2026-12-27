"use client";

import { acceptCompanyInvite } from "@eightblocks/contracts";
import { Button, Choices, Muted, Stack } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

const ANOTHER = "another";

/** An email only leads here. Whoever is signed in presses the button. */
export function JoinCompany({
  token,
  company,
  email,
  known,
}: {
  readonly token: string;
  readonly company: string;
  readonly email: string;
  /** Businesses that they order for already, if a roaster typed this one in. It may be the same one. */
  readonly known: readonly { readonly slug: string; readonly name: string }[];
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const same = known.find((c) => c.name.trim().toLowerCase() === company.trim().toLowerCase());
  const [into, setInto] = useState(same?.slug ?? ANOTHER);
  const join = () =>
    void run(
      async () => {
        const { slug } = await askApi(acceptCompanyInvite, {
          params: { token },
          body: { into: into === ANOTHER ? null : into },
        });
        router.push(paths.business(slug, "order"));
      },
      (error) =>
        error.code === "code_ended"
          ? "Somebody else has used this link. Ask for a new one."
          : (error.details as { why?: string }).why === "has_account"
            ? "That business has an account at this roaster already. Pick “Another business”."
            : null,
    );
  return (
    <Stack gap={[16, 20]}>
      {known.length > 0 ? (
        <Choices
          name="same"
          legend="Is it one that you order for already?"
          value={into}
          onChange={(v) => {
            setInto(v);
            setWrong("");
          }}
          options={[
            ...known.map((c) => ({
              value: c.slug,
              title: `Yes, it is ${c.name}`,
              detail: "One order sheet and one login for all your roasters",
            })),
            { value: ANOTHER, title: "No, another business", detail: `${company} gets its own page` },
          ]}
        />
      ) : null}
      <Stack gap={12}>
        <Button full busy={busy} onClick={join}>
          Order for {company}
        </Button>
        <Muted size={14}>You are signed in as {email}.</Muted>
        <Wrong>{wrong}</Wrong>
      </Stack>
    </Stack>
  );
}
