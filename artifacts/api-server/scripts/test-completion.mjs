import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const outputDir = fileURLToPath(new URL("../../../generated-artifacts/completion-tests/", import.meta.url));
await build({
  entryPoints: {
    receipts: fileURLToPath(new URL("../tests/completion-receipts.test.ts", import.meta.url)),
    unit: fileURLToPath(new URL("../../loodie/src/lib/analytics.test.ts", import.meta.url)),
    color: fileURLToPath(new URL("../../loodie/src/lib/color-preference.test.ts", import.meta.url)),
  },
  outdir: outputDir, outExtension: { ".js": ".cjs" },
  bundle: true, platform: "node", format: "cjs", external: ["pg-native"],
  // This test uses guest seats only. No live identity provider is contacted,
  // and the production router, room transaction and room view stay unchanged.
  plugins: [{
    name: "guest-auth-fixture",
    setup(b) {
      b.onResolve({ filter: /^@clerk\/express$/ }, () => ({ path: "guest-auth-fixture", namespace: "guest-auth-fixture" }));
      b.onLoad({ filter: /.*/, namespace: "guest-auth-fixture" }, () => ({
        contents: "export const getAuth = () => ({ userId: null });",
      }));
    },
  }],
});
execFileSync(process.execPath, ["--test", `${outputDir}/unit.cjs`, `${outputDir}/color.cjs`, `${outputDir}/receipts.cjs`], { stdio: "inherit" });
