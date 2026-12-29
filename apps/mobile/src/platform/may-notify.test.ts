import { describe, expect, it } from "vitest";
import { mayOf } from "./may-notify";

describe("whether a phone lets us show notices", () => {
  it("is open before anybody was asked, whatever the phone calls it", () => {
    expect(mayOf({ status: "undetermined", granted: false, canAskAgain: true, ios: { status: 0 } })).toBe(
      "not_asked",
    );
    // Android 13 and later: off for every new app, and "denied" from the start.
    expect(mayOf({ status: "denied", granted: false, canAskAgain: true })).toBe("not_asked");
  });
  it("is no once it does not ask any more", () => {
    expect(mayOf({ status: "denied", granted: false, canAskAgain: false, ios: { status: 1 } })).toBe("no");
    expect(mayOf({ status: "denied", granted: false, canAskAgain: false })).toBe("no");
  });
  it("is yes, also quietly", () => {
    expect(mayOf({ status: "granted", granted: true, canAskAgain: true })).toBe("yes");
    expect(mayOf({ status: "undetermined", granted: false, canAskAgain: true, ios: { status: 3 } })).toBe(
      "yes",
    );
  });
});
