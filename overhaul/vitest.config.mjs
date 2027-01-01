import path from "node:path";

const here = (file) => path.resolve(import.meta.dirname, file);
const ofWeb = (name) => here(`../apps/web/node_modules/${name}`);
export default {
  define: { __DEV__: "false" },
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: [
      { find: /^react-native$/, replacement: here("no-phone.ts") },
      { find: /^next\/(navigation|link)$/, replacement: here("no-next.tsx") },
      { find: /^server-only$/, replacement: here("../apps/web/src/nothing.ts") },
      // One React for the pages of before and of now.
      { find: /^react$/, replacement: ofWeb("react/index.js") },
      { find: /^react\/jsx-(dev-)?runtime$/, replacement: ofWeb("react/jsx-$1runtime.js") },
      { find: /^react-dom\/server$/, replacement: ofWeb("react-dom/server.node.js") },
    ],
  },
  test: {
    environment: "node",
    include: ["*.test.{ts,tsx}"],
    server: { deps: { inline: [/^(?!.*\/node_modules\/)/] } },
  },
};
