const fs = require("node:fs");
const path = require("node:path");
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
} = require("expo/config-plugins");

const NETWORK_SECURITY_CONFIG_XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="system" />
    </trust-anchors>
  </base-config>
</network-security-config>
`;

/**
 * Hardens Android manifest & network security configuration:
 * - Disables Android Auto Backup / ADB backup (android:allowBackup="false")
 * - Disables cleartext HTTP traffic (android:usesCleartextTraffic="false")
 * - Attaches res/xml/network_security_config.xml trusting only system CAs
 */
module.exports = function withAndroidSecurityHardening(config) {
  config = withAndroidManifest(config, (modConfig) => {
    const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(
      modConfig.modResults
    );
    mainApplication.$["android:allowBackup"] = "false";
    mainApplication.$["android:usesCleartextTraffic"] = "false";
    mainApplication.$["android:networkSecurityConfig"] = "@xml/network_security_config";
    return modConfig;
  });

  config = withDangerousMod(config, [
    "android",
    async (modConfig) => {
      const xmlDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "res",
        "xml"
      );
      fs.mkdirSync(xmlDir, { recursive: true });
      fs.writeFileSync(
        path.join(xmlDir, "network_security_config.xml"),
        NETWORK_SECURITY_CONFIG_XML,
        "utf8"
      );
      return modConfig;
    },
  ]);

  return config;
};
