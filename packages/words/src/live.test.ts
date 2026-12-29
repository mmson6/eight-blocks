import { describe, expect, it } from "vitest";
import { liveSentence, liveWords } from "./live";

const about = {
  shop: "Blue Door Coffee Roasters",
  note: "At the end of the bar.",
  name: "Dana Kim",
  bags: 1,
  timeZone: "America/Chicago",
  today: "2027-04-21",
};
const three = "2027-04-21T20:00:00Z";

describe("the order on the lock screen", () => {
  it("says where, until when, and where to stand", () => {
    const w = liveWords({ says: "ready", until: three }, about);
    expect(w).toMatchObject({
      title: "Ready at Blue Door",
      line: "At the end of the bar",
      time: { label: "Open until", hour: "3:00", half: "pm" },
      here: "I am here",
      no: "Not today",
    });
    expect(liveSentence(w)).toBe("At the end of the bar. Open until 3:00 pm");
    expect(liveWords({ says: "ready", until: three }, { ...about, bags: 3 }).line).toBe(
      "3 bags. At the end of the bar",
    );
    expect(liveWords({ says: "ready", until: three }, { ...about, note: null }).line).toBeNull();
  });

  it("shows the name as soon as somebody stands there, and no button any more", () => {
    for (const says of ["told", "seen", "say_name"] as const)
      expect(liveWords({ says }, about)).toMatchObject({ name: "Dana Kim", here: null, no: null });
    expect(liveWords({ says: "told" }, about).title).toBe("We told Blue Door");
    expect(liveWords({ says: "not_here", until: three }, about).here).toBe("I am here");
  });

  it("names the hour of the door, and never says tomorrow", () => {
    expect(liveWords({ says: "opens", at: three, again: true }, about)).toMatchObject({
      title: "Blue Door takes a break",
      time: { label: "Open again at", hour: "3:00", half: "pm" },
      here: null,
    });
    expect(liveWords({ says: "later", at: "2027-04-21T18:00:00Z" }, about)).toMatchObject({
      title: "Blue Door needs a little longer",
      time: { label: "Ready at", hour: "1:00", half: "pm" },
    });
    const closed = (opens: string | null) => liveWords({ says: "closed", opens }, about).line;
    expect(closed("2027-04-22T13:00:00Z")).toBe("Open again on Thursday at 8:00 am");
    expect(closed("2027-05-04T13:00:00Z")).toBe("Open again on Tuesday, May 4");
    expect(closed(null)).toBe("Your bag waits there");
  });
});
