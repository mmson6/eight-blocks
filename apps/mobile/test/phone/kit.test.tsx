import { afterAll, beforeAll, expect, test } from "@jest/globals";
import { act, screen } from "@testing-library/react-native";
import { DeviceEventEmitter, Platform } from "react-native";
import { buttons, close, open, type Part, start, stop, wrong } from "./app";
import { addressesOf, openWorld, type World } from "./world";

// What only an iPhone does, and no browser shows: it asks each page how the clock looks, and its keyboard lies over the lower half of a sheet.

const onIphone = Platform.OS === "ios" ? test : test.skip;

let world: World;
beforeAll(async () => {
  world = await openWorld();
  await start(world);
}, 120_000);
afterAll(stop);

const within = (part: Part | string): readonly Part[] =>
  typeof part === "string" ? [] : [part, ...part.children.flatMap(within)];
const everything = () => within(screen.root as unknown as Part);
/** What the page on top wants for the clock and the battery. */
const clock = () =>
  everything()
    .map((p) => p.props.statusBarStyle)
    .filter((style) => style !== undefined)
    .at(-1);

onIphone(
  "the clock is white on a dark coffee, and black again after it",
  async () => {
    expect(clock()).toBe("dark");
    await open("/coffee/blue-door/house-espresso");
    expect(clock()).toBe("light");
    // The top of the page is still seen above a sheet.
    await open("/hear?shop=blue-door");
    expect(clock()).toBe("light");
    await close();
    expect(clock()).toBe("dark");
    expect(wrong).toEqual([]);
  },
  60_000,
);

onIphone(
  "the buttons of a tall sheet come after its words while somebody types",
  async () => {
    const sheet = addressesOf(require("../../src/paths").paths, world).find((a) =>
      a.startsWith("/buy-again"),
    );
    expect(sheet).toBeDefined();
    await open(sheet ?? "");
    const moving = () =>
      everything().findLast((p) => p.props.automaticallyAdjustKeyboardInsets === true) as Part;
    const inIt = () => buttons(moving()).length;
    const before = inIt();
    await act(
      async () => void DeviceEventEmitter.emit("keyboardWillShow", { endCoordinates: { height: 336 } }),
    );
    expect(inIt()).toBeGreaterThan(before);
    await act(async () => void DeviceEventEmitter.emit("keyboardWillHide", {}));
    expect(inIt()).toBe(before);
    await close();
    expect(wrong).toEqual([]);
  },
  60_000,
);
