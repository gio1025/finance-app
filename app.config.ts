import type { ExpoConfig, ConfigContext } from "expo/config";

const packageInfo = require("./package.json") as { version: string };

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  version: packageInfo.version,
});
