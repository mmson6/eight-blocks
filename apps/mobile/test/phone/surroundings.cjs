// What is around the code on a phone, as Expo plays it, and beside it the line of this computer: the app asks a real server.
const Native = require("jest-expo/src/preset/nativeEnvironment.js");
const { addressOf } = require("./stage.cjs");

module.exports = class extends Native {
  async setup() {
    await super.setup();
    Object.assign(this.global, { lineOut: fetch, AbortController, AbortSignal, Headers, Response, Request });
    this.global.OUR_CONFIG.extra.site = addressOf(process.env.JEST_WORKER_ID);
  }
};
