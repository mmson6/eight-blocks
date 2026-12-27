"use client";

import {
  ChartBox,
  Columns,
  color,
  Dots,
  Falls,
  HBars,
  Heat,
  KEEP,
  Legend,
  Meter,
  OUT,
  REST,
  Runway,
  SegBar,
  Spark,
  Stacked,
  Table,
  TimeLines,
  Tips,
} from "@eightblocks/ui";
import { Piece } from "./kit";

const WEEKS = ["Mar 1", "Mar 8", "Mar 15", "Mar 22", "Mar 29", "Apr 5"];
const PLACES = [
  { name: "Eight Blocks", color: KEEP },
  { name: "Counter", color: color.ink },
];

export function Charts() {
  return (
    <Tips>
      <Piece name="Charts">
        <ChartBox
          title="What was kept, week by week"
          sub="After everything the shop costs"
          table={
            <Table
              caption="What was kept"
              columns={[{ name: "Week" }, { name: "Kept", right: true }]}
              rows={WEEKS.map((w, i) => ({
                key: w,
                cells: [w, `$${300 + i * 20}`],
                phone: { title: w, value: `$${300 + i * 20}` },
              }))}
            />
          }
          note="A week is Monday to Sunday."
        >
          <Columns
            label="What was kept in six weeks"
            unit="dollars"
            goal={{ value: 36_000, label: "Goal: $360" }}
            data={WEEKS.map((w, i) => ({
              name: `Week of ${w}`,
              value: i === 2 ? -4_000 : 30_000 + i * 2_000,
              text: i === 2 ? "−$40" : `$${300 + i * 20}`,
              label: w,
              ...(i === 5 ? { strong: true, over: "$400" } : {}),
            }))}
          />
        </ChartBox>
        <ChartBox title="Where it was sold" legend={<Legend items={PLACES} />}>
          <Stacked
            label="Sales by place"
            unit="dollars"
            keys={PLACES}
            before={WEEKS.map((_, i) => 90_000 + i * 3_000)}
            marks={[{ at: 3, text: "Market" }]}
            data={WEEKS.map((w, i) => ({
              name: `Week of ${w}`,
              label: w,
              parts: [40_000 + i * 5_000, 70_000],
            }))}
          />
        </ChartBox>
        <ChartBox title="The money until June">
          <TimeLines
            label="Money in the bank"
            unit="dollars"
            names={WEEKS}
            words={WEEKS}
            now={2}
            nowWords={["What was", "What we expect"]}
            floor={{ value: 200_000, label: "Never below $2,000" }}
            range={{
              low: [null, null, 420_000, 330_000, 180_000, 260_000],
              high: [null, null, 420_000, 430_000, 340_000, 460_000],
            }}
            series={[
              {
                name: "In the bank",
                color: KEEP,
                points: [380_000, 400_000, 420_000, 380_000, 260_000, 360_000],
              },
            ]}
          />
        </ChartBox>
        <ChartBox title="Weight lost in the roaster">
          <Dots
            label="Loss of the last batches"
            unit="points"
            low={14}
            high={16}
            middle={15}
            dots={[
              { name: "Apr 6", value: 15.1, text: "15.1%", label: "Apr 6" },
              { name: "Apr 8", value: 14.8, text: "14.8%" },
              { name: "Apr 13", value: 18.2, text: "18.2%", bad: true, beside: "18.2%", label: "Apr 13" },
            ]}
          />
        </ChartBox>
        <SegBar
          label="One bag of Guji"
          of="of this coffee"
          parts={[
            { name: "Beans", value: 780, text: "$7.80", color: OUT[0] },
            { name: "Bag and label", value: 100, text: "$1.00", color: OUT[2] },
            { name: "Left for you", value: 1_320, text: "$13.20", color: KEEP },
          ]}
        />
        <HBars
          label="Bags of each coffee"
          rows={[
            {
              name: "Ethiopia Guji",
              sub: "$22.00",
              value: 34,
              text: "34",
              usual: 30,
              usualText: "usually 30",
              to: "/help",
            },
            { name: "House Espresso", value: 12, text: "12", color: REST },
          ]}
        />
        <Falls
          label="From what was sold to what was kept"
          rows={[
            { name: "Sold", value: 186_000, text: "$1,860", kind: "in" },
            { name: "Beans", sub: "42 lb", value: 64_000, text: "$640", kind: "out" },
            { name: "The shop", value: 80_800, text: "$808", kind: "out" },
            { name: "Kept", value: 41_200, text: "$412", kind: "left" },
          ]}
        />
        <Falls
          label="A week that lost money"
          rows={[
            { name: "Sold", value: 60_000, text: "$600", kind: "in" },
            { name: "The shop", value: 80_800, text: "$808", kind: "out" },
            { name: "Lost", value: -20_800, text: "−$208", kind: "left" },
          ]}
        />
        <Meter label="36 of 90 pounds are left" value={36} max={90} mark={20} />
        <Heat
          label="Bags by day and coffee"
          columns={["Monday", "Tuesday", "Wednesday"]}
          short={["Mon", "Tue", "Wed"]}
          rows={[
            {
              name: "Ethiopia Guji",
              short: "Guji",
              cells: [
                { value: 2, text: "2" },
                { value: 14, text: "14" },
                { value: null, text: "" },
              ],
            },
            {
              name: "House Espresso",
              short: "House",
              cells: [
                { value: 6, text: "6" },
                { value: 9, text: "9" },
                { value: 11, text: "11" },
              ],
            },
          ]}
        />
        <Runway
          label="How long each green coffee lasts"
          weeks={6}
          labels={["Apr 15", "Apr 22", "Apr 29", "May 6", "May 13", "May 20"]}
          rows={[
            { name: "Ethiopia Guji", sub: "38 lb", days: 12, orderIn: 0, late: true, text: "Order today" },
            {
              name: "Brazil Cerrado",
              sub: "120 lb",
              days: 36,
              orderIn: 22,
              late: false,
              text: "Order by May 7",
            },
          ]}
        />
        <Spark label="Sales in six weeks" points={[3, 4, 3, 5, 6, 6]} />
      </Piece>
    </Tips>
  );
}
