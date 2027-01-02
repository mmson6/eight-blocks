import { getShopMenu, getTeam, invitePerson, type Role } from "@eightblocks/contracts";
import { INVITE_DAYS } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { renew } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { EmailField, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Qr } from "@eightblocks/phone/kit/qr";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { Choice, Hint, Tile } from "../kit/parts";
import { paths } from "../paths";
import { usePersonPress } from "../shop/person-press";
import { useShop } from "../shop/shop";

const WHAT: readonly { readonly role: Role; readonly name: string; readonly sub: string }[] = [
  { role: "staff", name: "Staff", sub: "Roast, pack, hand over, sold out. No money" },
  { role: "manager", name: "Manager", sub: "Also prices, coffees, problems, numbers" },
  { role: "accountant", name: "Accountant", sub: "Numbers and receipts. No customers" },
  { role: "owner", name: "Owner", sub: "Everything, including the bank and the team" },
];
const isEmail = (text: string): boolean => /^\S+@\S+\.\S{2,}$/.test(text.trim());

/** Somebody new on the team (8.6). The link works for a week, and only for this address. */
export function InviteSheet() {
  const { shop } = useShop();
  const back = useBack(paths.shopAt("team"));
  const { busy, wrong, run } = usePersonPress();
  const [role, setRole] = useState<Role>("staff");
  const [email, setEmail] = useState("");
  const [url, setUrl] = useState<string | null>(null);
  const send = (then: "back" | "show") =>
    run(
      async () => {
        const made = await ask(invitePerson, { params: { shop }, body: { email: email.trim(), role } });
        await renew(getTeam, getShopMenu);
        feel.done();
        if (then === "show") return setUrl(made.url);
        say(`The invite is on its way to ${email.trim()}.`);
        back();
      },
      (error) =>
        error.details.why === "on_the_team"
          ? "They are on your team already."
          : error.code === "too_often"
            ? "That was a lot of invites for one day. Please go on tomorrow."
            : null,
    );
  if (url)
    return (
      <Sheet
        title="Let them scan it"
        footer={
          <Button large onPress={back}>
            Done
          </Button>
        }
      >
        <Box at="center" gap={16} py={8}>
          <Qr text={url} label="Code of the invite" size={250} />
          <T k="body" center>
            {`It only works for ${email.trim()}, for ${w.daysLong(INVITE_DAYS)}. They have it as an email, too.`}
          </T>
        </Box>
      </Sheet>
    );
  return (
    <Sheet
      title="Invite somebody"
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} off={!isEmail(email)} onPress={() => void send("back")}>
            Send the invite
          </Button>
          <Button kind="soft" icon="qr" off={busy || !isEmail(email)} onPress={() => void send("show")}>
            Let them scan it here
          </Button>
        </>
      }
    >
      <Rows inset={58}>
        {WHAT.map((x) => (
          <Row
            key={x.role}
            title={x.name}
            sub={x.sub}
            unmarked
            picture={<Choice on={role === x.role} />}
            on={role === x.role}
            onPress={() => {
              feel.tick();
              setRole(x.role);
            }}
          />
        ))}
      </Rows>
      <Fields>
        <EmailField
          theirs
          name="Their email"
          value={email}
          onChange={setEmail}
          placeholder="leo@example.com"
        />
      </Fields>
      <Hint icon="lock">
        They open the link, install the app, and are in. It works for {w.daysLong(INVITE_DAYS)} and only for
        this address.
      </Hint>
      <Rows inset={62}>
        <Row
          title="Not on their own phone?"
          sub="The shop’s tablet needs no account. Under 18, it is the only way"
          picture={<Tile icon="tablet" />}
          to={paths.addTablet}
        />
      </Rows>
    </Sheet>
  );
}
