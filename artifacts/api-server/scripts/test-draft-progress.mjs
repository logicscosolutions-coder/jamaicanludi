import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const output = fileURLToPath(new URL("../../../generated-artifacts/draft-progress-tests.cjs", import.meta.url));
await build({
  entryPoints: [fileURLToPath(new URL("../tests/draft-progress.test.ts", import.meta.url))],
  outfile: output,
  bundle: true,
  platform: "node",
  format: "cjs",
  external: ["pg-native"],
});
execFileSync(process.execPath, ["--test", output], { stdio: "inherit" });
