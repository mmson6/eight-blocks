import path from "node:path";

const phone = path.resolve(import.meta.dirname, "no-phone.ts");
export default {
  define: { __DEV__: "false" },
  resolve: { alias: [{ find: /^react-native$/, replacement: phone }] },
  test: { environment: "node", include: ["*.test.ts"], server: { deps: { inline: true } } },
};
