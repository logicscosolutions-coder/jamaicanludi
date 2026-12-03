import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Never run this database-writing regression in a production process.
if (process.env.NODE_ENV === "production") {
  throw new Error("Room colour regressions must use the development database.");
}
const output = fileURLToPath(new URL("../../../generated-artifacts/room-colour-tests.cjs", import.meta.url));
await build({
  entryPoints: [fileURLToPath(new URL("../tests/room-colours.test.ts", import.meta.url))],
  outfile: output, bundle: true, platform: "node", format: "cjs", external: ["pg-native"],
  plugins: [{
    name: "guest-only-auth",
    setup(b) {
      // No provider calls or test-account headers: every HTTP client is a real guest.
      b.onResolve({ filter: /^@clerk\/express$/ }, () => ({ path: "guest-only-auth", namespace: "guest-only-auth" }));
      b.onLoad({ filter: /.*/, namespace: "guest-only-auth" }, () => ({
        contents: "export const getAuth = () => ({ userId: null }); export const clerkClient = {};",
      }));
    },
  }],
});
execFileSync(process.execPath, ["--test", output], {
  stdio: "inherit", env: { ...process.env, NODE_ENV: "development" },
});
