// Which of our two apps a script is about: APP_FOLDER is its folder. Without it, it is the app for customers. Both as `APP_KIND=test`.

import path from "node:path";

export const root = path.resolve(process.env.APP_FOLDER ?? path.join(import.meta.dirname, ".."));
const isRoasters = path.basename(root) === "roasters";
export const id = isRoasters ? "market.eightblocks.roasters.test" : "market.eightblocks.app.test";
export const scheme = isRoasters ? "eightblocksroasterstest" : "eightblockstest";
