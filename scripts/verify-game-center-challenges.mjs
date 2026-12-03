/** Static package validation only; no Apple API or app execution. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const folder = new URL("docs/game-center/challenges/", root);
const catalog = JSON.parse(await readFile(new URL("catalog.json", folder), "utf8"));
const lifetime = JSON.parse(await readFile(new URL("docs/game-center/catalog.json", root), "utf8"));
assert.equal(catalog.status, "PREPARATION_ONLY_NOT_IMPLEMENTED_OR_REGISTERED");
assert.equal(catalog.permanentSettingsApproved, false);
assert.equal(catalog.existingAppleRecordsChecked, false);
assert.equal(catalog.challenges.length, 2);
assert.equal(catalog.proposedFixedFormat.signedInHumans, 1);
assert.equal(catalog.proposedFixedFormat.computers, 3);
assert.equal(catalog.proposedFixedFormat.computerDifficulty, "standard");
const ids = new Set([lifetime.leaderboard.proposedId, ...lifetime.achievements.map(a => a.proposedId)]);
for (const [index, challenge] of catalog.challenges.entries()) {
  for (const id of [challenge.proposedChallengeId, challenge.leaderboard.proposedId]) {
    assert.match(id, /^com\.logicsco\.jamaicanludi\.[a-z.]+$/);
    assert.ok(!ids.has(id), `Duplicate proposed ID: ${id}`);
    ids.add(id);
  }
  assert.equal(challenge.repeatable, true);
  assert.equal(challenge.leaderboard.type, "classic");
  assert.equal(challenge.leaderboard.scoreFormat, "integer");
  assert.equal(challenge.leaderboard.submissionType, "best-score");
  assert.equal(challenge.leaderboard.sortOrder, index === 0 ? "high-to-low" : "low-to-high");
  const png = await readFile(new URL(`artwork/${challenge.artwork}`, folder));
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(png.readUInt32BE(16), 3840);
  assert.equal(png.readUInt32BE(20), 2160);
  assert.equal(png[24], 8);
  assert.equal(png[25], 2, "Apple artwork must be RGB with no alpha channel");
  let resolution;
  for (let offset = 8; offset < png.length; offset += png.readUInt32BE(offset) + 12) {
    if (png.subarray(offset + 4, offset + 8).toString() !== "pHYs") continue;
    assert.equal(png[offset + 16], 1);
    resolution = [png.readUInt32BE(offset + 8), png.readUInt32BE(offset + 12)].map(v => v * 0.0254);
  }
  assert.ok(resolution?.every(v => v >= catalog.imageSpecification.minimumPpi));
  const svg = await readFile(new URL(`artwork/${challenge.artwork.replace(".png", ".svg")}`, folder), "utf8");
  assert.match(svg, /width="3840" height="2160"/);
  assert.ok(!/<(?:image|script)\b|\bhref=/.test(svg), "Artwork must contain no scripts or linked assets");
  for (const line of challenge.artTitleLines) assert.ok(svg.includes(line));
  console.log(`${challenge.englishDisplayName}: 3840×2160, 8-bit RGB, opaque, ${resolution.map(v => v.toFixed(2)).join("×")} ppi; proposed IDs distinct.`);
}
assert.match(catalog.challenges[1].leaderboard.scoreSourceProposal, /must never submit zero/);
console.log("Both preparation-only challenge packages passed static validation.");
