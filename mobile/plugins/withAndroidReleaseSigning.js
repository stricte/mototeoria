const { withAppBuildGradle } = require("expo/config-plugins");

const RELEASE_SIGNING_BLOCK = `        release {
            if (project.hasProperty('MOTOTEORIA_UPLOAD_STORE_FILE')) {
                storeFile file(MOTOTEORIA_UPLOAD_STORE_FILE)
                storePassword MOTOTEORIA_UPLOAD_STORE_PASSWORD
                keyAlias MOTOTEORIA_UPLOAD_KEY_ALIAS
                keyPassword MOTOTEORIA_UPLOAD_KEY_PASSWORD
            }
        }`;

/**
 * Configures Android release signing in app/build.gradle using optional Gradle properties
 * (-PMOTOTEORIA_UPLOAD_*). Falls back to debug signing when no upload keystore is provided
 * (for preview/test APK builds).
 */
module.exports = function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (modConfig) => {
    let contents = modConfig.modResults.contents;

    if (!contents.includes("MOTOTEORIA_UPLOAD_STORE_FILE")) {
      contents = contents.replace(
        /(signingConfigs\s*\{\s*debug\s*\{[\s\S]*?\}\s*)(\})/,
        `$1\n${RELEASE_SIGNING_BLOCK}\n    $2`
      );
    }

    contents = contents.replace(
      /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
      `$1signingConfig project.hasProperty('MOTOTEORIA_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug`
    );

    modConfig.modResults.contents = contents;
    return modConfig;
  });
};
