import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const output = fileURLToPath(new URL("../../../generated-artifacts/store-import-tests.cjs", import.meta.url));
await build({
  entryPoints: [fileURLToPath(new URL("../tests/store-imports.test.ts", import.meta.url))],
  outfile: output, bundle: true, platform: "node", format: "cjs", external: ["pg-native"],
});
execFileSync(process.execPath, ["--test", output], {
  stdio: "inherit", env: { ...process.env, NODE_ENV: "production", LOG_LEVEL: "silent" },
});
