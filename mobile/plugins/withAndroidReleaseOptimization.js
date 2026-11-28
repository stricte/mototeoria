const { withGradleProperties } = require("expo/config-plugins");

function upsertGradleProperty(properties, key, value) {
  const existing = properties.find((item) => item.type === "property" && item.key === key);
  if (existing) {
    existing.value = value;
  } else {
    properties.push({ type: "property", key, value });
  }
}

/**
 * Enables Android R8 bytecode minification/optimization and unused resource
 * shrinking for release builds (.apk / .aab).
 */
module.exports = function withAndroidReleaseOptimization(config) {
  return withGradleProperties(config, (modConfig) => {
    upsertGradleProperty(modConfig.modResults, "android.enableMinifyInReleaseBuilds", "true");
    upsertGradleProperty(
      modConfig.modResults,
      "android.enableShrinkResourcesInReleaseBuilds",
      "true"
    );
    return modConfig;
  });
};
