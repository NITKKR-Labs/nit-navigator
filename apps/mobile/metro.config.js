// Metro config for the pnpm monorepo (node-linker=hoisted).
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

// Watch the whole repo so workspace packages (@nav/contracts, @nav/core) hot-reload.
config.watchFolders = [workspaceRoot];
// Resolve from the app first, then the hoisted root node_modules.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];
// Workspace packages are TypeScript sources with `exports`; let Metro honour them.
config.resolver.unstable_enablePackageExports = true;

module.exports = config;
