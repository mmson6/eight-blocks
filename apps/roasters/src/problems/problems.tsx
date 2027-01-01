import { type AnswerOf, listShopProblems } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Round } from "@eightblocks/phone/kit/round";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { isIphone } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { type ReactNode, useState } from "react";
import { SpotIs, useChosenInside, useLeave } from "../kit/beside";
import { ListColumn, Split } from "../kit/in-tab";
import { Pane } from "../kit/pane";
import { Swatch, Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { OneProblem } from "./one";
import { Pattern, PatternOnPhone } from "./pattern";

type Problems = AnswerOf<typeof listShopProblems>;
type Line = Problems["problems"][number];

/** In the place of a problem: what all of them together say. */
const PATTERN = "pattern";

export const useProblems = () => {
  const { shop } = useShop();
  return useAsk(listShopProblems, { params: { shop } }, { keep: true, fresh: 30, every: 120 });
};

/** Everything that went wrong in six months (7.1). On a tablet one of them stands beside the list. */
export function ProblemsPage({ chosen }: { readonly chosen?: string }) {
  const isPhone = useShape() === "phone";
  const isShops = useTablet() !== null;
  const of = useProblems();
  if (!isPhone) return <OnTablet of={of} chosen={chosen ?? null} />;
  return (
    <Pane
      title={isShops ? "Questions" : "Problems"}
      home={paths.today}
      gap={12}
      onRefresh={() => of.refetch()}
      right={<Round icon="plus" label="Something went wrong here" to={paths.addProblem} />}
    >
      <Loaded of={of} needs="The list of problems">
        {(p) => <List page={p} />}
      </Loaded>
    </Pane>
  );
}
/** The same address on every device: on a phone a page of its own, on a tablet the one that stands beside the list. */
export function ProblemPage({ id = "" }: { readonly id?: string }) {
  return useShape() === "phone" ? <OneProblem id={id} /> : <ProblemsPage key={id} chosen={id} />;
}
export function PatternPage() {
  return useShape() === "phone" ? <PatternOnPhone /> : <ProblemsPage chosen={PATTERN} />;
}

function OnTablet({
  of,
  chosen,
}: {
  readonly of: ReturnType<typeof useProblems>;
  readonly chosen: string | null;
}) {
  const leave = useLeave(paths.today);
  const isShops = useTablet() !== null;
  const [open, setOpen] = useState(chosen);
  useChosenInside(
    "index",
    open === null || open === chosen ? null : open === PATTERN ? paths.pattern : paths.problem(open),
  );
  const p = of.data;
  /** What waits for an answer comes first, then the newest one from here. */
  const first =
    p?.questions[0]?.id ??
    (isShops ? null : (p?.problems.find((x) => x.place === "eightblocks")?.id ?? null));
  const shown = open ?? first;
  return (
    <Split
      list={
        <ListColumn
          head={
            <Box row gap={12} pb={6}>
              <Round icon={isIphone ? "back" : "backArrow"} label="Back" onPress={leave} ground="fill" />
              <T k="h1" flex>
                {isShops ? "Questions" : "Problems"}
              </T>
              <Round icon="plus" label="Something went wrong here" to={paths.addProblem} ground="fill" />
            </Box>
          }
        >
          <Loaded of={of} needs="The list of problems">
            {(page) => <List page={page} shown={shown} onOpen={setOpen} />}
          </Loaded>
        </ListColumn>
      }
    >
      <SpotIs value={{ how: "beside", leave: null, close: () => setOpen(null) }}>
        {shown === PATTERN ? (
          <Pattern />
        ) : shown ? (
          <OneProblem key={shown} id={shown} />
        ) : p ? (
          <Pane>
            <T k="h1">Nothing waits for you.</T>
          </Pane>
        ) : null}
      </SpotIs>
    </Split>
  );
}

/** What a question is about, short enough for a line. */
const questionLine = (q: Problems["questions"][number]): string =>
  q.kind === "given_to_someone_else"
    ? `Who picked up ${w.firstName(q.name)}’s bag?`
    : `Is ${w.firstName(q.name)}’s bag still there?`;

function List({
  page: p,
  shown,
  onOpen,
}: {
  readonly page: Problems;
  readonly shown?: string | null;
  /** On a tablet it opens beside the list. */
  readonly onOpen?: (id: string) => void;
}) {
  const { work, can } = useShop();
  const isShops = useTablet() !== null;
  const opens = (id: string) =>
    onOpen
      ? { onPress: () => onOpen(id), shown: shown === id }
      : { to: id === PATTERN ? paths.pattern : paths.problem(id) };
  const lines = p.problems.filter((x) => x.status !== "waits_for_shop");
  const [open, over] = [
    lines.filter((x) => x.status === "waits_for_us" || x.status === "disagreed"),
    lines.filter((x) => x.status === "solved" || x.status === "nothing"),
  ];
  const section = (title: string, some: readonly Line[]): ReactNode =>
    some.length > 0 ? (
      <Rows title={title} inset={42}>
        {some.map((x) => (
          <Row
            key={x.id}
            title={w.problemKind(x.kind)}
            sub={`${x.name ?? w.PROBLEM_PLACES[x.place]}, ${w.dateName(x.on)}`}
            end={endOf(x)}
            picture={<Swatch color={x.color ?? "straw"} />}
            {...(x.place === "eightblocks" ? opens(x.id) : {})}
          />
        ))}
      </Rows>
    ) : null;
  return (
    <>
      {p.questions.length > 0 ? (
        <Rows inset={62}>
          {p.questions.map((q) => (
            <Row
              key={q.id}
              title={questionLine(q)}
              sub={`Answer by ${w.deadline(q.answerBy, work.timeZone, work.today)}`}
              picture={<Tile icon="clock" shade="amber" />}
              {...opens(q.id)}
            />
          ))}
        </Rows>
      ) : null}
      {isShops ? (
        <T k="small" tone="soft">
          {p.questions.length > 0
            ? "This tablet asks, because whoever stands here sees the shelf. The owner and the managers have it on their phones, too. The first answer counts."
            : "Nothing waits for an answer here."}
        </T>
      ) : (
        <>
          {p.stops.length > 0 ? (
            <Rows inset={62}>
              {p.stops.map((s) => (
                <Row
                  key={s.id}
                  title={`${w.shortCoffee(s.coffee)} from ${w.day(s.roastedOn, work.today)} is stopped`}
                  sub="What is left to do"
                  picture={<Tile icon="warning" shade={s.kind === "safety" ? "red" : "amber"} />}
                  to={paths.stopped(s.id)}
                />
              ))}
            </Rows>
          ) : null}
          {section("We look at these", open)}
          {section("Solved", over)}
          {p.problems.length === 0 && p.questions.length === 0 ? (
            <T tone="soft">
              Nothing went wrong. If something does, it stands here, with what it cost and who paid.
            </T>
          ) : null}
          {p.problems.length > 0 ? <PatternCard page={p} {...opens(PATTERN)} /> : null}
          {can.manager || p.problems.length > 0 ? (
            <T k="small" tone="soft">
              {`Since ${w.monthName(p.since, work.today)}: ${w.count(p.problems.length, "problem")}, and ${w.count(p.orders, "order")} from here.`}
            </T>
          ) : null}
        </>
      )}
    </>
  );
}
const endOf = (x: Line): string | undefined =>
  x.onUs ? "On us" : x.costCents ? w.usd(x.costCents) : undefined;

/** One kind stands out: then it says which. */
function PatternCard({
  page: p,
  to,
  onPress,
  shown,
}: {
  readonly page: Problems;
  readonly to?: ReturnType<typeof paths.problem>;
  readonly onPress?: () => void;
  readonly shown?: boolean;
}) {
  const isPhone = useShape() === "phone";
  const most = w.mostProblems(p.problems);
  if (!most || !isPhone)
    return (
      <Rows inset={62}>
        <Row
          title="What the pattern says"
          {...(most
            ? { sub: `${w.shareOf(most.count, p.problems.length)}: ${w.goesOn(w.problemKind(most.kind))}` }
            : {})}
          picture={<Tile icon="chart" />}
          to={to}
          onPress={onPress}
          shown={shown}
        />
      </Rows>
    );
  return (
    <Card>
      <Box gap={12}>
        <Box gap={4}>
          <T k="h2">{`${w.shareOf(most.count, p.problems.length)}: ${w.goesOn(w.problemKind(most.kind))}.`}</T>
          <T tone="soft">{w.PROBLEM_ADVICE[most.kind]?.text ?? "Open each of them before you worry."}</T>
        </Box>
        <Button kind="soft" to={paths.pattern}>
          What the pattern says
        </Button>
      </Box>
    </Card>
  );
}
