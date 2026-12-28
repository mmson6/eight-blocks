import { useKept } from "./kept-value";

export const useVibration = () => useKept("vibration", true);
/** A computer does not shake. */
const nothing = (): void => undefined;
export const feel = { tick: nothing, done: nothing, no: nothing };
