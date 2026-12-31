"use client";

import {
  type AnswerOf,
  cancelHandOver,
  confirmHandOver,
  type getTeam,
  handOverRoastery,
} from "@eightblocks/contracts";
import { Button, Field, Lined, Muted, SmallTitle, Split, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type HandOver = AnswerOf<typeof getTeam>["handOver"];

/** Selling the roastery: two people say yes, and until then nothing changes (Web 9.7, 5.75). */
export function HandOverPage({
  shop,
  name,
  handOver,
  today,
  hasCafes,
}: {
  readonly shop: string;
  readonly name: string;
  readonly handOver: HandOver;
  readonly today: string;
  /** It supplies businesses, and they pay by invoice. */
  readonly hasCafes: boolean;
}) {
  return (
    <Split
      width={340}
      gap={[32, 56]}
      side={
        <Lined className="lined--stack">
          <SmallTitle as="h2">What happens then</SmallTitle>
          <Muted as="p">The new owner signs the agreement and connects their own bank.</Muted>
          <Muted as="p">
            What you earned until that day goes to your bank, with the sales tax on it. The team, the coffees
            and the page stay as they are.
          </Muted>
          <Muted as="p">
            New orders wait until the new owner has signed. Orders that are paid go on. If a customer gets
            money back for an older one later, it comes off the new owner’s payout.
          </Muted>
          {hasCafes ? (
            <Muted as="p">Invoices of cafés and offices that are open then are paid to the new owner.</Muted>
          ) : null}
          <Muted as="p">
            Take your numbers along before that. Afterwards only the new owner can open them.{" "}
            <a className="link" href={paths.shop(shop, "review/sources/everything")}>
              Download everything
            </a>
          </Muted>
        </Lined>
      }
    >
      {handOver === null ? (
        <Start shop={shop} />
      ) : handOver.confirmed ? (
        <Waiting shop={shop} handOver={handOver} today={today} />
      ) : (
        <Confirm shop={shop} name={name} handOver={handOver} today={today} />
      )}
    </Split>
  );
}

function Start({ shop }: { readonly shop: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const ask = (event: FormEvent) => {
    event.preventDefault();
    const to = email.trim().toLowerCase();
    if (!w.isEmail(to)) return setWrong("Type an email, like name@example.com.");
    void run(
      async () => {
        await askApi(handOverRoastery, { params: { shop }, body: { email: to } });
        router.refresh();
      },
      (error) =>
        error.details.why === "yourself"
          ? "This is your own address."
          : error.details.why === "bank_first"
            ? "Money waits for you here, and no bank is connected. Connect yours first, so that it does not go to the new owner."
            : null,
    );
  };
  return (
    <form onSubmit={ask} noValidate className="narrow-tool">
      <Stack gap={18}>
        <Field
          label="Email of the new owner"
          type="email"
          inputMode="email"
          autoComplete="off"
          placeholder="you@example.com"
          value={email}
          wrong={wrong}
          help="You both get an email. Nothing changes until both say yes."
          onChange={(e) => {
            setEmail(e.target.value);
            setWrong("");
          }}
        />
        <div>
          <Button type="submit" full="phone" busy={busy}>
            Hand over the roastery
          </Button>
        </div>
      </Stack>
    </form>
  );
}

function useCancel(shop: string) {
  const router = useRouter();
  const call = useCall();
  const cancel = () =>
    call.run(async () => {
      await askApi(cancelHandOver, { params: { shop } });
      router.refresh();
    });
  return { ...call, cancel };
}

interface OpenProps {
  readonly shop: string;
  readonly handOver: NonNullable<HandOver>;
  readonly today: string;
}

function Confirm({ shop, name, handOver, today }: OpenProps & { readonly name: string }) {
  const router = useRouter();
  const { busy, wrong, run, cancel } = useCancel(shop);
  if (!handOver.mine) {
    return (
      <Text as="p" size={17}>
        Another owner wants to hand the roastery over to {handOver.to}, and has not confirmed it yet.
      </Text>
    );
  }
  return (
    <Stack gap={20} className="narrow-tool">
      <Text as="p" size={17}>
        You want to give {name} to <strong className="t--break">{handOver.to}</strong>. After they say yes,
        you cannot open it anymore.
      </Text>
      <Wrong>{wrong}</Wrong>
      <Button
        full
        busy={busy}
        onClick={() =>
          void run(
            async () => {
              await askApi(confirmHandOver, { params: { shop } });
              router.refresh();
            },
            (error) => (error.code === "too_late" ? "This is over. Start again if you still want it." : null),
          )
        }
      >
        Yes, hand it over
      </Button>
      <Button look="second" full onClick={() => void cancel()}>
        No, stop it
      </Button>
      <Muted>If you do nothing, it ends on {w.day(handOver.until, today)}.</Muted>
    </Stack>
  );
}

function Waiting({ shop, handOver, today }: OpenProps) {
  const { busy, wrong, cancel } = useCancel(shop);
  return (
    <Stack gap={20} className="narrow-tool">
      <Text as="p" size={17} role="status">
        We wrote to <strong className="t--break">{handOver.to}</strong>. They have until{" "}
        {w.day(handOver.until, today)} to say yes. Until then everything is yours.
      </Text>
      <Wrong>{wrong}</Wrong>
      <div>
        <Button look="second" busy={busy} onClick={() => void cancel()}>
          Stop it
        </Button>
      </div>
    </Stack>
  );
}
