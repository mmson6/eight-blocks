// The app as a phone runs it, without a phone (docs/MOBILE.md, part 3): the code for an iPhone and the one for Android, and played parts
// where Swift and Kotlin would answer. Jest, because Expo and React Native give their played parts only to Jest.
const path = require("node:path");
const { getConfig } = require("expo/config");
const { addressOf } = require("./stage.cjs");

const root = path.join(__dirname, "../..");
// One app for all tests of a file, as on a phone. Otherwise it would be closed after each.
process.env.RNTL_SKIP_AUTO_CLEANUP = "true";
/** What a phone gets of app.config.ts. */
const { exp: ours } = getConfig(root, { isPublicConfig: true });

const phone = (os) => ({
  displayName: os,
  preset: `jest-expo/${os}`,
  rootDir: root,
  globals: { OUR_CONFIG: { ...ours, extra: { ...ours.extra, site: addressOf(os) } } },
  testEnvironment: "<rootDir>/test/phone/surroundings.cjs",
  testMatch: ["<rootDir>/test/phone/*.test.tsx"],
  resolver: "react-native-reanimated/jest/resolver",
  setupFiles: ["react-native-gesture-handler/jestSetup"],
  setupFilesAfterEnv: ["<rootDir>/test/phone/parts.ts"],
  moduleNameMapper: {
    ...require(`jest-expo/${os}/jest-preset.js`).moduleNameMapper,
    // A map takes its pictures in one size. Metro finds them by that, and Jest does not.
    "^(.*/assets/map/\\w+)\\.png$": "$1@3x.png",
  },
  // These come as they were written, and Babel makes them ready, like Metro does.
  transformIgnorePatterns: [
    "node_modules/(?!(\\.pnpm/)?((jest-)?react-native|@react-native|expo|@expo|@stripe|@eightblocks|standard-navigation|uqr|zod))",
  ],
});

module.exports = {
  // What the app keeps for a week it would wait for.
  forceExit: true,
  globalSetup: "./stage.cjs",
  globalTeardown: "./stage-end.cjs",
  projects: [phone("ios"), phone("android")],
};
