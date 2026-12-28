"use client";

import {
  Amount,
  Button,
  ButtonLink,
  Check,
  Chips,
  Choices,
  Crumbs,
  Facts,
  Field,
  Figure,
  Grid,
  Halves,
  Icon,
  IconButton,
  Inline,
  Line,
  Lined,
  Lines,
  type Look,
  Money,
  Muted,
  Note,
  OnComputer,
  OnPhone,
  P,
  PageTitle,
  Panel,
  Photo,
  Progress,
  Row,
  Rule,
  SearchBox,
  Section,
  Segments,
  Select,
  Sheet,
  Slider,
  SmallTitle,
  Split,
  Stack,
  State,
  Stepper,
  Table,
  Text,
  TextArea,
  TextLink,
  Tiles,
  Timeline,
  Title,
  Toggle,
  ToolTitle,
  Wrap,
} from "@eightblocks/ui";
import { type ReactNode, useState } from "react";
import { LogoPicture } from "../frames/logo";

const LOOKS: readonly Look[] = ["main", "second", "ink", "quiet", "danger", "chip", "chosen"];
const GUJI = { url: "/pictures/cup.jpg", alt: "A cup of coffee from above" };

/** One piece, in every state it has. */
export const Piece = ({ name, children }: { readonly name: string; readonly children: ReactNode }) => (
  <section aria-label={name}>
    <Stack gap={14}>
      <SmallTitle>{name}</SmallTitle>
      {children}
    </Stack>
  </section>
);

export function Words() {
  return (
    <>
      <Piece name="Words">
        <ToolTitle>Your roasts</ToolTitle>
        <Title>Roasted on Tuesday, in your hands on Wednesday</Title>
        <Text strong>Blue Door Roasters</Text>
        <P>We roast on Tuesday and Thursday. Orders close the evening before.</P>
        <Muted>The bag keeps for four weeks.</Muted>
        <Text tone="accent">Ready now</Text>
        <Text tone="error">The card was declined.</Text>
        <Text tone="warning">Two bags left</Text>
        <P>
          Read <Inline to="/help">how it works</Inline>, or{" "}
          <Inline to="mailto:hello@eightblocks.example">write to us</Inline>.
        </P>
        <Row gap={20} wrap>
          <TextLink to="/taste">All coffee</TextLink>
          <TextLink to="https://www.usps.com" size={15}>
            Track it at USPS
          </TextLink>
        </Row>
        <Row gap={20} align="baseline" wrap>
          <Figure size={[56, 72]}>Tue 20</Figure>
          <Figure size={40} tone="accent">
            12
          </Figure>
          <Amount size={32}>$45.00</Amount>
        </Row>
        <Row>
          <LogoPicture height={28} />
        </Row>
      </Piece>
      <Piece name="States and notes">
        <Row gap={20} wrap>
          <State>Draft</State>
          <State tone="good">Paid</State>
          <State tone="on">Taking orders</State>
          <State tone="look">Needs a look</State>
          <State tone="bad">Declined</State>
        </Row>
        <Note live={false} title="Orders close today at 6:00 pm">
          <span>Then the roast begins.</span>
        </Note>
        <Note live={false} kind="calm" title="Saved" />
        <Note live={false} kind="look" title="One number is missing">
          <span>Without it we cannot say what was kept.</span>
        </Note>
        <Note live={false} kind="bad" title="Your bank sent $38.76 back" icon="money">
          <span>
            The money is safe. <Inline to="/help">What to do now</Inline>
          </span>
        </Note>
      </Piece>
    </>
  );
}

export function Buttons() {
  return (
    <Piece name="Buttons">
      <Row gap={10} wrap>
        {LOOKS.map((look) => (
          <Button key={look} look={look}>
            {look}
          </Button>
        ))}
      </Row>
      <Row gap={10} wrap>
        {LOOKS.map((look) => (
          <Button key={look} look={look} small>
            small {look}
          </Button>
        ))}
      </Row>
      <Row gap={10} wrap>
        <Button busy>Pay $45.00</Button>
        <Button disabled>Sold out</Button>
        <Button look="second" disabled>
          Not today
        </Button>
        <ButtonLink to="/taste">Find coffee</ButtonLink>
        <ButtonLink to="https://www.usps.com" look="second" outside>
          usps.com
          <Icon name="out" size={18} />
        </ButtonLink>
      </Row>
      <Button full="phone">Across a phone</Button>
      <Button full spread>
        <span>View bag, 2 bags</span>
        <span className="num">$45.00</span>
      </Button>
      <Row gap={10}>
        <IconButton icon="heart" label="Follow Blue Door" />
        <IconButton icon="bell" label="Tell me" look="round" />
        <IconButton icon="more" label="More" look="lined" />
        <IconButton icon="bag" label="Your bag" to="/bag" />
        <IconButton icon="edit" label="Edit, not possible now" disabled />
      </Row>
    </Piece>
  );
}

type Way = "pickup" | "ship";

export function Fields() {
  const [way, setWay] = useState<Way>("pickup");
  const [mill, setMill] = useState("whole");
  const [grind, setGrind] = useState<string | null>("whole");
  const [tastes, setTastes] = useState<readonly string[]>(["bright"]);
  const [on, setOn] = useState(true);
  const [price, setPrice] = useState(2200);
  const [bags, setBags] = useState(1);
  const [search, setSearch] = useState("");
  return (
    <Piece name="Fields">
      <Grid cols={[1, 2]} gap={[20, 32]} rowGap={20}>
        <Field label="Name" defaultValue="Dana Kim" />
        <Field label="Phone" optional help="Only the mail reads it." inputMode="tel" />
        <Field label="Email" defaultValue="dana@" wrong="This address is not complete." />
        <Field label="Rent" beside="per month" defaultValue="2,400" inputMode="decimal" />
        <Field label="Order" defaultValue="EB-1042" disabled />
        <Select
          label="Grind"
          value={mill}
          onChange={(e) => setMill(e.target.value)}
          options={[
            { value: "whole", label: "Whole bean" },
            { value: "drip", label: "Drip" },
          ]}
        />
        <TextArea label="A line for the box" optional help="Up to 200 letters." />
        <TextArea label="What happened?" wrong="Say in one sentence what is wrong." />
      </Grid>
      <Segments
        label="How do you get it?"
        value={way}
        onChange={setWay}
        options={[
          { value: "pickup", label: "Pick up" },
          { value: "ship", label: "Ship" },
        ]}
      />
      <Choices
        name="grind"
        legend="How do you brew?"
        value={grind}
        onChange={setGrind}
        options={[
          { value: "whole", title: "I grind it myself", detail: "It stays fresh the longest." },
          { value: "drip", title: "In a drip machine" },
          {
            value: "turkish",
            title: "In an ibrik",
            detail: "This roaster cannot grind so fine.",
            disabled: true,
          },
        ]}
      />
      <Chips
        label="Taste"
        wrap
        chosen={tastes}
        onPress={(t) => setTastes((all) => (all.includes(t) ? all.filter((x) => x !== t) : [...all, t]))}
        options={[
          { value: "bright", label: "Fruity and bright" },
          { value: "sweet", label: "Sweet and round" },
          { value: "dark", label: "Dark and rich" },
        ]}
      />
      <Check defaultChecked>Remember this address</Check>
      <Check sub="We write when it is on the shelf.">Tell me</Check>
      <Check disabled>Not here</Check>
      <Toggle label="Look every night" sub="At 2:10 in the morning" on={on} onChange={setOn} />
      <Toggle label="Only for an owner" on={false} onChange={setOn} disabled />
      <Slider
        label="Price of a bag"
        sub="Now $22.00"
        shown={`$${(price / 100).toFixed(2)}`}
        value={price}
        min={1800}
        max={3000}
        step={50}
        onChange={setPrice}
      />
      <Stepper label="Ethiopia Guji Hambela" value={bags} onChange={setBags} max={3} />
      <SearchBox label="A coffee, a roaster or a taste" value={search} onChange={setSearch} />
    </Piece>
  );
}

export function Lists() {
  const [sheet, setSheet] = useState(false);
  return (
    <>
      <Piece name="Lists">
        <Crumbs path={[{ name: "Roasters", to: "/cities" }, { name: "Blue Door Roasters" }]} />
        <Lines label="Today">
          <Line title="Dana K." sub="2 bags, EB-1042" to="/help" value="$45.00" />
          <Line title="Lee P." sub="1 bag, EB-1043">
            <Button small look="second">
              Hand over
            </Button>
          </Line>
          <Line title="French press" sub="30 g to 500 g" below>
            <Button small look="second">
              Edit
            </Button>
            <Button small look="quiet">
              Take away
            </Button>
          </Line>
        </Lines>
        <Tiles
          tiles={[
            { name: "Sold", value: "$1,860", sub: "24 more than last week" },
            { name: "Kept", value: "$412" },
            { name: "Bags", value: "86", sub: "of 90" },
          ]}
        />
        <Table
          caption="Payouts"
          columns={[{ name: "Week" }, { name: "Orders", right: true }, { name: "To your bank", right: true }]}
          rows={[
            {
              key: "1",
              cells: ["Apr 19 to 25", "2", "$38.76"],
              phone: { title: "Apr 19 to 25", sub: "2 orders", value: "$38.76" },
            },
            {
              key: "2",
              cells: ["Apr 12 to 18", "5", "$96.10"],
              phone: { title: "Apr 12 to 18", sub: "5 orders", value: "$96.10" },
            },
          ]}
          foot={["Together", "7", "$134.86"]}
        />
        <Table
          cards
          caption="Counter sales"
          columns={[{ name: "Coffee" }, { name: "Bags" }]}
          rows={[
            {
              key: "guji",
              cells: [
                "Ethiopia Guji Hambela",
                <Field key="f" label="Bags of Guji" hideLabel defaultValue="12" />,
              ],
            },
          ]}
        />
        <Halves>
          <Facts
            rows={[["Roasted", "Tue, Apr 20"], ["Ground for", "Drip"], null, ["Name on it", "Dana Kim"]]}
          />
          <Money
            rows={[
              { label: "2 bags", value: "$45.00" },
              { label: "We pay", value: "−$3.00", kind: "ours" },
              { label: "Before tax", value: "$42.00", kind: "sum" },
              { label: "Total", value: "$42.94", kind: "total" },
            ]}
          />
        </Halves>
        <Facts sentences rows={[["Who pays?", "We do, if the box was lost on the way."]]} />
        <Progress share={0.6} label="60 of 100 bags" />
        <Timeline
          steps={[
            { name: "Paid", detail: "Thu, Apr 15", state: "done" },
            { name: "Roasts", detail: "Tue, Apr 20", state: "next" },
            { name: "Ready", state: "later" },
          ]}
        />
        <Timeline
          across
          steps={[
            { name: "Paid", state: "done" },
            { name: "Roasts", state: "done" },
            { name: "Ready", detail: "from 10:00 am", state: "next" },
          ]}
        />
      </Piece>
      <Piece name="Places">
        <Split side={<Panel>A narrow part beside it.</Panel>} width={280}>
          <Lined>
            <P>The main part, under a dark line.</P>
          </Lined>
        </Split>
        <Rule />
        <Wrap max={600}>
          <OnPhone>
            <Text>Only on a phone</Text>
          </OnPhone>
          <OnComputer>
            <Text>Only on a computer</Text>
          </OnComputer>
        </Wrap>
        <Section
          title="Roasting next"
          sub="Two of them on Tuesday"
          more={{ label: "All of them", to: "/cities" }}
        >
          <Grid cols={[2, 4]} gap={16}>
            <Photo photo={GUJI} name="Ethiopia Guji Hambela" height={[160, 220]} />
            <Photo photo={GUJI} name="Ethiopia Guji Hambela" height={[160, 220]} decorative position="top" />
            <Photo photo={null} name="Rwanda Nyamasheke" height={[160, 220]} />
            <Photo photo={null} name="Beside its name" height={[160, 220]} decorative />
          </Grid>
        </Section>
      </Piece>
      <Piece name="A panel over the page">
        <Button look="second" onClick={() => setSheet(true)}>
          Open the panel
        </Button>
        {sheet ? (
          <Sheet title="Take this size away?" onClose={() => setSheet(false)}>
            <Stack gap={16}>
              <P>Nobody has it in the bag at the moment.</P>
              <Row gap={10} wrap>
                <Button look="danger" onClick={() => setSheet(false)}>
                  Take it away
                </Button>
                <Button look="second" onClick={() => setSheet(false)}>
                  Keep it
                </Button>
              </Row>
            </Stack>
          </Sheet>
        ) : null}
      </Piece>
    </>
  );
}

export const GalleryTitle = () => <PageTitle>Every piece, in every state</PageTitle>;
