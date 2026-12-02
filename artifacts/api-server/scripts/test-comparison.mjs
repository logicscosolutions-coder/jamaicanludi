import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const output = fileURLToPath(new URL("../../../generated-artifacts/comparison-tests.cjs", import.meta.url));
await build({
  entryPoints: [fileURLToPath(new URL("../tests/comparison.test.ts", import.meta.url))],
  outfile: output, bundle: true, platform: "node", format: "cjs", external: ["pg-native"],
  // Only the test harness supplies account identity. Production uses Clerk middleware unchanged.
  plugins: [{
    name: "fixture-auth",
    setup(b) {
      b.onResolve({ filter: /^@clerk\/express$/ }, () => ({ path: "fixture-auth", namespace: "fixture-auth" }));
      b.onLoad({ filter: /.*/, namespace: "fixture-auth" }, () => ({
        contents: `export const getAuth = req => ({ userId: req.get("x-fixture-account") || null });`,
      }));
    },
  }],
});
execFileSync(process.execPath, ["--test", output], { stdio: "inherit" });
