"use client";

import {
  addStaff,
  changeStaff,
  forgetStaffKey,
  type OurStaffPage,
  removeStaff,
} from "@eightblocks/contracts";
import {
  Button,
  Field,
  Icon,
  Note,
  Row,
  Select,
  Sheet,
  Stack,
  State,
  Table,
  Text,
  TextLink,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";
import { paths } from "../../paths";

type Person = OurStaffPage["staff"][number];
const CAN = [
  { value: "answer_customers", label: "Answer, refund, stop a batch. No fees, no payouts" },
  { value: "everything", label: "Everything" },
] as const;
const canOf = (p: Person): string => CAN.find((c) => c.value === p.can)?.label ?? "";

/** Who may open these pages, and what each may do (Web 10.17). */
export function StaffTable({ page: p, mayAll }: { readonly page: OurStaffPage; readonly mayAll: boolean }) {
  const [open, setOpen] = useState<Person | "new" | null>(null);
  const [told, setTold] = useState<string | null>(null);
  return (
    <Stack gap={16}>
      <Table
        caption="Our own people"
        columns={[
          { name: "Name", width: "30%" },
          { name: "Can do", width: "36%" },
          { name: "Passkey", width: "18%" },
          { name: <span className="sr-only">Change it</span> },
        ]}
        rows={p.staff.map((person) => {
          const key = (
            <State key="k" tone={person.passkeySince ? "good" : "look"}>
              {person.passkeySince ? "On" : "Not yet"}
            </State>
          );
          const edit = mayAll ? (
            <Button
              key="e"
              look="second"
              small
              aria-label={`Edit ${person.name}`}
              onClick={() => setOpen(person)}
            >
              Edit
            </Button>
          ) : null;
          const name = (
            <TextLink key="n" to={paths.admin("staff", { by: person.email })}>
              {person.name}
            </TextLink>
          );
          return {
            key: person.email,
            cells: [name, canOf(person), key, edit],
            phone: { title: name, sub: canOf(person), under: key, action: edit },
          };
        })}
      />
      {mayAll ? (
        <div>
          <Button look="second" small onClick={() => setOpen("new")}>
            <Icon name="plus" size={18} />
            Add someone
          </Button>
        </div>
      ) : null}
      <div role="status">{told ? <Note title={told} live={false} /> : null}</div>
      {open ? (
        <PersonSheet
          person={open === "new" ? null : open}
          isMe={open !== "new" && open.email === p.me}
          onClose={() => setOpen(null)}
          onDone={setTold}
        />
      ) : null}
    </Stack>
  );
}

function PersonSheet({
  person: p,
  isMe,
  onClose,
  onDone,
}: {
  /** null: somebody new. */
  readonly person: Person | null;
  readonly isMe: boolean;
  readonly onClose: () => void;
  readonly onDone: (told: string) => void;
}) {
  const router = useRouter();
  const [f, setF] = useState({
    name: p?.name ?? "",
    email: p?.email ?? "",
    can: p?.can ?? ("answer_customers" as Person["can"]),
  });
  const [sure, setSure] = useState<"remove" | "key" | null>(null);
  const { busy, wrong, setWrong, run } = useCall();
  const first = w.firstName(p?.name ?? "");
  const finish = (told: string) => {
    onDone(told);
    onClose();
    router.refresh();
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (f.name.trim().length === 0) return setWrong("What is their name?");
    if (!p && !/^\S+@\S+\.\S+$/.test(f.email.trim())) return setWrong("An email like name@example.com.");
    void run(
      async () => {
        if (p) {
          await askApi(changeStaff, {
            params: { email: p.email },
            body: { name: f.name.trim(), can: f.can },
          });
          finish(`${f.name.trim()} is saved.`);
        } else {
          await askApi(addStaff, { body: { email: f.email.trim(), name: f.name.trim(), can: f.can } });
          finish(
            `${f.name.trim()} is on the list. Tell them to sign in at ${window.location.host}/admin with this email. The first visit sets up their passkey.`,
          );
        }
      },
      (error) =>
        error.details.why === "one_of_us"
          ? "This person is on the list already."
          : error.details.why === "the_last_one"
            ? "Somebody has to be left who may do everything."
            : error.details.field === "email"
              ? "An email like name@example.com."
              : null,
    );
  };
  const last = (error: { readonly details: Readonly<Record<string, unknown>> }) =>
    error.details.why === "the_last_one" ? "Somebody has to be left who may do everything." : null;
  if (p && sure) {
    const removes = sure === "remove";
    return (
      <Sheet
        title={removes ? `Take ${first} off the list` : `Forget the passkey of ${first}`}
        onClose={onClose}
      >
        <Stack gap={18}>
          <Text>
            {removes
              ? `${first} cannot open these pages any more, from this minute on. What they did stays in the log.`
              : `For a phone or computer that is gone. Every passkey of ${first} goes, and every session ends. They sign in with a code by email and set up a new one.`}
          </Text>
          <Wrong>{wrong}</Wrong>
          <Row gap={10} wrap>
            <Button
              look="danger"
              busy={busy}
              onClick={() =>
                void run(async () => {
                  await askApi(removes ? removeStaff : forgetStaffKey, { params: { email: p.email } });
                  finish(removes ? `${p.name} is off the list.` : `The passkeys of ${p.name} are gone.`);
                }, last)
              }
            >
              {removes ? "Take them off" : "Forget it"}
            </Button>
            <Button look="second" onClick={() => setSure(null)}>
              Back
            </Button>
          </Row>
        </Stack>
      </Sheet>
    );
  }
  return (
    <Sheet title={p ? `Edit ${p.name}` : "Add someone"} onClose={onClose}>
      <form onSubmit={save} noValidate>
        <Stack gap={18}>
          <Field
            label="Name"
            maxLength={80}
            autoComplete="off"
            value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })}
          />
          {p ? null : (
            <Field
              label="Email"
              type="email"
              autoComplete="off"
              value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value })}
              help="They sign in with it, so it has to be their own."
            />
          )}
          <Select
            label="Can do"
            value={f.can}
            onChange={(e) => setF({ ...f, can: e.target.value as Person["can"] })}
            options={CAN}
          />
          <Wrong>{wrong}</Wrong>
          <Row gap={10} wrap>
            <Button type="submit" busy={busy} full="phone">
              {p ? "Save" : "Add"}
            </Button>
            {p && !isMe && p.passkeySince ? (
              <Button look="second" full="phone" onClick={() => setSure("key")}>
                Their device is lost
              </Button>
            ) : null}
            {p ? (
              <Button look="danger" full="phone" onClick={() => setSure("remove")}>
                Take off the list
              </Button>
            ) : null}
          </Row>
        </Stack>
      </form>
    </Sheet>
  );
}
