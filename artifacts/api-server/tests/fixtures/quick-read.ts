/** Fresh-process persistence probe, compiled only by the fixture test runner. */
import { readQuick } from "../../src/lib/quick-store";
import { pool } from "@workspace/db";
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => { input += chunk; });
process.stdin.on("end", async () => {
  try {
    const { identity, account } = JSON.parse(input);
    if (!/^[a-f0-9]{64}$/.test(identity)) throw new Error("Invalid fixture identity");
    const view = await readQuick(identity, account);
    process.stdout.write(JSON.stringify(view.assignment));
  } finally { await pool.end(); }
});
