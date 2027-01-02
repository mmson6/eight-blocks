import { expect, it } from "vitest";
import type { Stage } from "../today/matters";
import { homeOf } from "./home-of";

const at = (place: Parameters<typeof homeOf>[0]["place"], stage: Partial<Stage> | null, boxes = 0) =>
  homeOf({ place, stage: stage as Stage | null, boxes });

it("stands on the page that its place needs", () => {
  expect(at("counter", null)).toEqual({ to: "/orders", list: "shelf" });
  expect(at("counter", { is: "shelf" }).to).toBe("/shelf-ready");
  expect(at("counter", { is: "count" }).to).toBe("/closing");
  expect(at("counter", { is: "roast" }).to).toBe("/orders");
  expect(at("roaster", { is: "shelf" }).to).toBe("/roast");
  expect(at("roaster", { is: "late_roast" }).to).toBe("/");
  expect(at("packing", { is: "pack", on: "2027-04-20" }).to).toBe("/pack/2027-04-20");
  expect(at("packing", { is: "calm" }, 2)).toEqual({ to: "/orders", list: "ship" });
});

it("for everything it is the first page, and the roast while one runs", () => {
  expect(at("all", { is: "shelf" }).to).toBe("/");
  expect(at("all", { is: "roast", isBegun: false }).to).toBe("/");
  expect(at("all", { is: "roast", isBegun: true }).to).toBe("/roast");
});
