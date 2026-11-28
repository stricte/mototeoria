const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "..");

const config = getDefaultConfig(projectRoot);

// Allow Metro to resolve pure TS modules in ../shared and bundled JSON catalogs in ../public/data
config.watchFolders = [
  path.resolve(workspaceRoot, "shared"),
  path.resolve(workspaceRoot, "public", "data"),
];

// Anchor resolution in mobile/node_modules while blocking root web node_modules (prevents dual-React conflicts)
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, "node_modules")];

const rootNodeModulesPattern = new RegExp(
  `^${path.resolve(workspaceRoot, "node_modules").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[/\\\\].*$`
);
const existingBlockList = config.resolver.blockList;
config.resolver.blockList = Array.isArray(existingBlockList)
  ? [...existingBlockList, rootNodeModulesPattern]
  : existingBlockList
    ? [existingBlockList, rootNodeModulesPattern]
    : [rootNodeModulesPattern];

module.exports = config;
