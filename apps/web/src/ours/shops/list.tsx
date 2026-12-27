import type { OurShopList, ShopsShown } from "@eightblocks/contracts";
import { ButtonLink, Muted, Row, State, Table } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../../paths";
import { shopPath } from "./path";

const TONES: Readonly<Record<string, "bad" | "look" | "good">> = {
  waiting: "look",
  open: "good",
  held: "bad",
  leaving: "look",
};

export const ShopTabs = ({ on, counts }: { readonly on: ShopsShown } & Pick<OurShopList, "counts">) => {
  const tab = (show: ShopsShown, words: string) => (
    <ButtonLink
      key={show}
      look={on === show ? "chosen" : "chip"}
      small
      to={paths.admin("roasteries", { show: show === "all" ? undefined : show })}
    >
      {words} · {counts[show]}
    </ButtonLink>
  );
  return (
    <Row gap={10} wrap as="nav" aria-label="Which roasteries">
      {tab("all", "All")}
      {tab("waiting", "Waiting")}
      {tab("open", "Open")}
      {tab("paused", "Paused")}
      {tab("setting_up", "Getting ready")}
      {counts.left > 0 || on === "left" ? tab("left", "Left") : null}
    </Row>
  );
};

const BANK = { connected: "Connected", begun: "Begun", none: "Not yet" } as const;

/** Web 10.7 */
export function ShopTable({ page }: { readonly page: OurShopList }) {
  if (page.shops.length === 0) return <Muted size={16}>Nobody is in this list.</Muted>;
  return (
    <Table
      caption="Roasteries"
      columns={[
        { name: "Roastery", width: "22%" },
        { name: "Status", width: "16%" },
        { name: "Fee plan", width: "13%" },
        { name: "Orders, 30 days", right: true, width: "10%" },
        { name: "On time", right: true, width: "9%" },
        { name: "Problems", right: true, width: "9%" },
        { name: "Bank", width: "10%" },
        { name: <span className="sr-only">Open</span> },
      ]}
      rows={page.shops.map((s) => {
        const tone = TONES[s.state];
        const words =
          s.state === "leaving" && s.leavesOn
            ? `Leaves ${w.monthDay(s.leavesOn)}`
            : s.state === "held" && s.heldBecause
              ? (w.HELD_WHY[s.heldBecause] ?? "Stopped")
              : (w.SHOP_STATES[s.state] ?? s.state);
        const button = s.state === "waiting" ? "Check" : s.state === "prepared" ? "Go on" : "Open";
        const to = s.state === "prepared" ? `${shopPath(s.slug)}/prepare` : shopPath(s.slug);
        const open = (
          <ButtonLink key="o" look="second" small to={to} label={`${button} ${s.name}`}>
            {button}
          </ButtonLink>
        );
        const sells = s.state !== "prepared" && s.state !== "setting_up" && s.state !== "page_only";
        return {
          key: s.slug,
          cells: [
            s.name,
            <State key="s" {...(tone ? { tone } : {})}>
              {words}
            </State>,
            s.plan?.name ?? "",
            sells ? String(s.orders) : "",
            w.onTime(s.onTimeBps),
            sells ? String(s.problems) : "",
            BANK[s.bank],
            open,
          ],
          phone: {
            title: s.name,
            sub: [
              words,
              s.plan?.name,
              sells ? w.count(s.orders, "order") : null,
              s.onTimeBps === null ? null : `${w.onTime(s.onTimeBps)} on time`,
              s.problems > 0 ? w.count(s.problems, "problem") : null,
            ]
              .filter(Boolean)
              .join(", "),
            action: open,
          },
        };
      })}
    />
  );
}
