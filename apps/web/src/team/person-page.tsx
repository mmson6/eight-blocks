"use client";

import { changePerson, removePerson, type TeamPerson } from "@eightblocks/contracts";
import {
  Button,
  Choices,
  Lined,
  Muted,
  Rule,
  Sheet,
  SmallTitle,
  Split,
  Stack,
  Text,
  Toggle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { ROLES, type TeamRole } from "./team-words";

/** What one person may do, and the way out (Web 9.7). */
export function PersonPage({ shop, person }: { readonly shop: string; readonly person: TeamPerson }) {
  const router = useRouter();
  const [role, setRole] = useState<TeamRole>(person.role);
  const [seesReview, setSees] = useState(person.seesReview);
  const [answers, setAnswers] = useState(person.answersCustomers);
  const [asking, setAsking] = useState(false);
  const { busy, wrong, run } = useCall();
  const name = person.name || person.email;
  const first = person.name ? w.firstName(person.name) : "this person";
  const at = { params: { shop, person: person.id } };
  const back = () => {
    router.push(paths.shop(shop, "team"));
    router.refresh();
  };
  const save = () =>
    run(
      async () => {
        await askApi(changePerson, { ...at, body: { role, seesReview, answersCustomers: answers } });
        back();
      },
      (error) => (error.details.why === "last_owner" ? "A roastery always has at least one owner." : null),
    );
  const remove = () =>
    run(
      async () => {
        await askApi(removePerson, at);
        back();
      },
      (error) => (error.details.why === "last_owner" ? "A roastery always has at least one owner." : null),
    );
  return (
    <Split
      width={340}
      gap={[32, 56]}
      side={
        <Stack gap={16}>
          <Lined className="lined--stack">
            <SmallTitle as="h2">Removing someone</SmallTitle>
            <Muted as="p">
              They are out at once, on every device. What they did stays in the history with their name.
            </Muted>
          </Lined>
          <Lined className="lined--stack">
            <SmallTitle as="h2">Selling the roastery?</SmallTitle>
            <Muted as="p">
              Hand it over instead. The new owner signs the agreement and connects their own bank.
            </Muted>
            <div>
              <a className="link" href={paths.shop(shop, "team/hand-over")}>
                Hand over the roastery
              </a>
            </div>
          </Lined>
        </Stack>
      }
    >
      <Stack gap={[24, 32]}>
        <Choices
          name="role"
          legend={`What ${first} can do`}
          hideLegend
          value={role}
          onChange={setRole}
          options={ROLES.map((r) => ({ value: r.value, title: r.name, detail: r.long }))}
        />
        {role === "staff" ? (
          <Stack className="lined-both">
            <Toggle
              label="May see the Monday review"
              sub="What you kept. Off unless you switch it on"
              on={seesReview}
              onChange={setSees}
            />
            <Rule />
            <Toggle
              label="May answer customers"
              sub="Under your roastery’s name"
              on={answers}
              onChange={setAnswers}
            />
          </Stack>
        ) : null}
        <Wrong>{asking ? "" : wrong}</Wrong>
        <div className="row row--wrap" style={{ gap: 12 }}>
          <Button full="phone" busy={busy} onClick={() => void save()}>
            Save
          </Button>
          <Button look="danger" full="phone" onClick={() => setAsking(true)}>
            Remove {first}
          </Button>
        </div>
      </Stack>
      {asking ? (
        <Sheet title={`Remove ${name}?`} onClose={() => setAsking(false)}>
          <Stack gap={18}>
            <Text as="p" size={16}>
              They cannot open {`your shop`} any more, from this moment on. You can invite them again at any
              time.
            </Text>
            <Wrong>{wrong}</Wrong>
            <Button look="danger" full busy={busy} onClick={() => void remove()}>
              Remove {first}
            </Button>
            <Button look="second" full onClick={() => setAsking(false)}>
              Keep {first}
            </Button>
          </Stack>
        </Sheet>
      ) : null}
    </Split>
  );
}
