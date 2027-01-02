import { afterAll, beforeAll, expect, test } from "@jest/globals";
import { Platform } from "react-native";
import { all, close, place, press, start, stop, wrong } from "./app";
import { openWorld, type World } from "./world";

// Somebody taps a notice. Often that is what opens the app, and then it has to find its page before anything is there.

/** What the native part of `expo-notifications` hands over. On Android what we send along is text. */
function noticeOf(id: string, opens: string, kind: string) {
  const ours = { opens, kind };
  const sent = Platform.OS === "android" ? { dataString: JSON.stringify(ours) } : { data: ours };
  return {
    date: 0,
    request: {
      identifier: id,
      content: { title: "Ready to pick up", body: "Blue Door is open until 3:00 pm.", ...sent },
      trigger: { type: "push" },
    },
  };
}
const tapOn = (
  notice: ReturnType<typeof noticeOf>,
  button = "expo.modules.notifications.actions.DEFAULT",
) => ({
  notification: notice,
  actionIdentifier: button,
});
const { notices } = globalThis.phone;

let world: World;
beforeAll(async () => {
  world = await openWorld();
  notices.tap(tapOn(noticeOf("first", `/orders/${world.ready.number}`, "ready")));
  await start(world);
}, 120_000);
afterAll(stop);

const tap = (notice: ReturnType<typeof noticeOf>, button?: string) =>
  press(() => notices.tap(tapOn(notice, button)));

test("the one that opened the app shows its page, once", async () => {
  expect(place()).toBe(`/order/${world.ready.number}`);
  expect(all()).toMatch(/Come by until 3:00\spm/);
  await close();
  expect(place()).toBe("/");
  expect(wrong).toEqual([]);
});

test("one that is tapped while the app is open, and a button under it", async () => {
  await tap(noticeOf("second", `/orders/${world.regular.number}`, "shipped"));
  expect(place()).toBe(`/order/${world.regular.number}`);
  await close();
  await tap(noticeOf("third", `/orders/${world.ready.number}`, "ready"), "friend");
  expect(place()).toBe("/friend");
  await close();
  await tap(noticeOf("fourth", "/shelf/again/blue-door/ethiopia-guji-hambela", "runs_out"), "nothing");
  expect(place()).toBe("/");
  await press(() => notices.arrive(noticeOf("fifth", `/orders/${world.ready.number}`, "ready")));
  expect(place()).toBe("/");
  expect(wrong).toEqual([]);
});
