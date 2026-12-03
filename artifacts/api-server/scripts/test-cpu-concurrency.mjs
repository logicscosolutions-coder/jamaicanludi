import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const output = fileURLToPath(new URL("../../../generated-artifacts/cpu-concurrency-tests.cjs", import.meta.url));
await build({
  entryPoints: [fileURLToPath(new URL("../tests/cpu-concurrency.test.ts", import.meta.url))],
  outfile: output, bundle: true, platform: "node", format: "cjs", external: ["pg-native"],
  // These are anonymous guest seats. Only the external identity provider is
  // stubbed; HTTP routing, game rules, transactions and PostgreSQL are real.
  plugins: [{ name: "guest-auth", setup(b) {
    b.onResolve({ filter: /^@clerk\/express$/ }, () => ({ path: "guest-auth", namespace: "guest-auth" }));
    b.onLoad({ filter: /.*/, namespace: "guest-auth" }, () => ({ contents: `
      export const getAuth = () => ({ userId: null });
      export const clerkClient = { users: { async getUser() {
        throw new Error("CPU concurrency tests must not contact the identity provider");
      } } };
    ` }));
  } }],
});
execFileSync(process.execPath, ["--test", "--test-timeout=30000", output], {
  stdio: "inherit", cwd: fileURLToPath(new URL("../../../", import.meta.url)),
});
