import { makeShared } from "./shared";

/** Our server does not take everything from this version anymore. Each call that it refuses for that reason says so here. */
export const tooOld = makeShared<{ readonly is: boolean }>({ is: false });
