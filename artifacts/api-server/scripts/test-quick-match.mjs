import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const output = fileURLToPath(new URL("../../../generated-artifacts/quick-match-tests.cjs", import.meta.url));
await build({
  entryPoints: [fileURLToPath(new URL("../tests/fixtures/quick-read.ts", import.meta.url))],
  outfile: fileURLToPath(new URL("../../../generated-artifacts/quick-read.cjs", import.meta.url)),
  bundle: true, platform: "node", format: "cjs", external: ["pg-native"],
});
await build({
  entryPoints: [fileURLToPath(new URL("../tests/quick-match.test.ts", import.meta.url))],
  outfile: output, bundle: true, platform: "node", format: "cjs", external: ["pg-native"],
  plugins: [{ name: "fixture-auth", setup(b) {
    b.onResolve({ filter: /^@clerk\/express$/ }, () => ({ path: "fixture-auth", namespace: "fixture-auth" }));
    b.onLoad({ filter: /.*/, namespace: "fixture-auth" }, () => ({ contents: `
      export const getAuth=req=>({userId:req.get("x-fixture-account")||null});
      export const clerkClient={users:{async getUser(id){
        if(id.endsWith("-outage"))throw Error("fixture provider outage");
        return {primaryEmailAddressId:"primary",emailAddresses:[{id:"primary",
          emailAddress:id.includes("-owner-")?"owner@quick.test":"other@quick.test",verification:{status:"verified"}}]};
      }}};
    ` }));
  }}],
});
execFileSync(process.execPath, ["--test", output], {
  stdio: "inherit", cwd: fileURLToPath(new URL("../../../", import.meta.url)),
  env: { ...process.env, NODE_ENV: "production" },
});
