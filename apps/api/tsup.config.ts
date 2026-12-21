import { defineConfig } from "tsup";

// Bundle the workspace packages (@nav/*) into one output; leave every npm dependency external
// so it is loaded from node_modules at runtime (keeps CJS libraries working under ESM).
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  platform: "node",
  target: "node22",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  noExternal: [/^@nav\//],
  esbuildPlugins: [
    {
      name: "externalize-npm-deps",
      setup(build) {
        build.onResolve({ filter: /^[^./]/ }, (args) => (args.path.startsWith("@nav/") ? undefined : { path: args.path, external: true }));
      },
    },
  ],
});
