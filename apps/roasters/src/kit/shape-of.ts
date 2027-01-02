/** phone: one page at a time. wide: a tablet that lies, with a list and what is chosen beside it. upright: a tablet that stands. */
export type Shape = "phone" | "upright" | "wide";

const TABLET = 700;
const LIES = 900;
/** By the room that there is, and not by the device: half a tablet beside the cash register is a phone. */
export const shapeOf = (width: number, height: number): Shape =>
  width < TABLET || height < 480 ? "phone" : width >= LIES && width > height ? "wide" : "upright";
