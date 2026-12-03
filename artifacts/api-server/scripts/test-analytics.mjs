import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const output = fileURLToPath(new URL("../../../generated-artifacts/analytics-tests.cjs", import.meta.url));
await build({
  entryPoints: [fileURLToPath(new URL("../tests/analytics.test.ts", import.meta.url))],
  outfile: output, bundle: true, platform: "node", format: "cjs", external: ["pg-native"],
  plugins: [{
    name: "fixture-auth",
    setup(b) {
      b.onResolve({ filter: /^@clerk\/express$/ }, () => ({ path: "fixture-auth", namespace: "fixture-auth" }));
      b.onLoad({ filter: /.*/, namespace: "fixture-auth" }, () => ({
        contents: `
          const users=()=>[process.env.ANALYTICS_FIXTURE_OWNER,process.env.ANALYTICS_FIXTURE_PLAYER].map(id=>({id,username:"Fixture player",firstName:null,lastName:null,createdAt:Date.UTC(2026,0,1)}));
          export const getAuth=req=>({userId:req.get("x-fixture-account")||null});
          export const clerkClient={users:{
            getUser:async id=>({id,primaryEmailAddressId:"primary",emailAddresses:[{id:"primary",emailAddress:id===process.env.ANALYTICS_FIXTURE_OWNER?"admin@example.invalid":"player@example.invalid",verification:{status:"verified"}}]}),
            getUserList:async p=>{const all=users().filter(u=>!p.userId||p.userId.includes(u.id));return {data:all.slice(p.offset||0,(p.offset||0)+(p.limit||20)),totalCount:all.length};}
          }};
        `,
      }));
    },
  }],
});
execFileSync(process.execPath, ["--test", output], { stdio: "inherit" });
