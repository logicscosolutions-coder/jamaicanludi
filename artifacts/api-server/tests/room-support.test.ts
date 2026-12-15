import assert from "node:assert/strict";
import test from "node:test";
import { isPlayableRoom } from "../src/lib/room-support.ts";

test("private rooms with more than four seats are blocked while Quick Match remains separate", () => {
  assert.equal(isPlayableRoom("private", 2, 2), true);
  assert.equal(isPlayableRoom("private", 4, 4), true);
  assert.equal(isPlayableRoom("private", 5, 4), false);
  assert.equal(isPlayableRoom("private", 4, 5), false);
  assert.equal(isPlayableRoom("quick", 4, 4), true);
});
