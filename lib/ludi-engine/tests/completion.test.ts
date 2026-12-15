import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, committedStarts, committedCompletions, createGame, join, publicGame, type Game } from "../src/index.ts";
import { legacyPlaying } from "./legacy-fixture.ts";

function table(count = 4) {
  if (count > 4) return legacyPlaying(count);
  const g = createGame("SECRET", "Private name", count, "seat-0", "Private corner");
  for (let i = 1; i < count; i++) join(g, `Name ${i}`, `seat-${i}`);
  applyAction(g, "seat-0", { type: "start" });
  return g;
}
function finish(g: Game, seat: number) {
  g.turnIndex = seat;
  const h = g.trackLength + 5;
  g.players[seat].homeUnlocked = true;
  g.players[seat].pieces = [h - 1, h, h, h];
  g.dice = [1, 2]; g.remainingDice = [0];
  return applyAction(structuredClone(g), `seat-${seat}`, { type: "move", piece: 0, dice: [0] });
}

test("starts belong to lobby -> playing commits, not rendering, restores, actions or rematch lobbies", () => {
  for (let count = 2; count <= 4; count++) {
    const lobby = createGame("PRIVATE", "Private name", count, "host");
    for (let i = 1; i < count; i++) join(lobby, `Name ${i}`, `guest-${i}`);
    lobby.players[1].isCpu = true;
    const playing = applyAction(structuredClone(lobby), "host", { type: "start" });
    for (const mode of ["practice", "online"] as const) {
      assert.deepEqual(committedStarts(lobby, playing, mode), [{
        name: "ludi_game_started", player_count: count, mode, has_cpu: true, outcome: "normal",
      }]);
      assert.deepEqual(committedStarts(playing, structuredClone(playing), mode), []);
      assert.deepEqual(committedStarts(lobby, lobby, mode), []);
      assert.deepEqual(committedStarts({ ...playing, status: "finished" }, lobby, mode), []);
    }
    assert.equal(publicGame(playing, "host").completionEvents, undefined);
  }
});

test("2–10 players emit first place once, then one full completion, with allowlisted data only", () => {
  for (let count = 2; count <= 10; count++) {
    let before = table(count);
    const all = [];
    for (let seat = 0; seat < count - 1; seat++) {
      const after = finish(before, seat);
      all.push(...committedCompletions(before, after, "online"));
      assert.deepEqual(committedCompletions(after, structuredClone(after), "online"), []);
      before = after;
    }
    assert.deepEqual(all, [
      { name: "ludi_first_place", player_count: count, mode: "online", has_cpu: false, outcome: "normal" },
      { name: "ludi_game_completed", player_count: count, mode: "online", has_cpu: false, outcome: "normal" },
    ]);
    assert.equal(publicGame(before, "seat-0").completionEvents, undefined);
  }
});

test("forfeit-only wins do not become first-place claims; earned placings survive departures", () => {
  const before = table(2);
  const after = applyAction(structuredClone(before), "seat-1", { type: "leave" });
  assert.deepEqual(committedCompletions(before, after, "online").map(e => [e.name, e.outcome]),
    [["ludi_game_completed", "forfeit"]]);
  let g = finish(table(4), 0);
  g = applyAction(g, "seat-0", { type: "leave" });
  const next = finish(g, 1);
  const final = finish(next, 2);
  assert.equal(committedCompletions(next, final, "online")[0].outcome, "normal");
});

test("CPU tick receipts belong to the committed transition, not simulations, polls, or old games", () => {
  const before = table(2);
  before.players[1].isCpu = true;
  before.turnIndex = 1;
  const h = before.trackLength + 5;
  before.players[1].homeUnlocked = true;
  before.players[1].pieces = [h - 1, h, h, h];
  before.dice = [1, 2]; before.remainingDice = [0]; before.cpuNextActionAt = 1;
  const snapshot = structuredClone(before);
  publicGame(before, "seat-1"); // includes legal-move simulations
  assert.deepEqual(before, snapshot);
  const after = applyAction(structuredClone(before), "seat-0", { type: "game_tick" }, 10000);
  const events = committedCompletions(before, after, "online");
  assert.equal(events.length, 2);
  assert.ok(events.every(e => e.has_cpu));
  const duplicateTick = applyAction(structuredClone(after), "seat-0", { type: "game_tick" }, 10001);
  assert.deepEqual(committedCompletions(after, duplicateTick, "online"), []);
  delete after.finishOrder;
  assert.deepEqual(committedCompletions(after, after, "practice"), []);
});

test("rematches generate fresh transitions without replaying the prior result", () => {
  const complete = finish(table(2), 0);
  const lobby = applyAction(structuredClone(complete), "seat-0", { type: "rematch" });
  assert.deepEqual(committedCompletions(complete, lobby, "online"), []);
  const started = applyAction(structuredClone(lobby), "seat-0", { type: "start" });
  const final = finish(started, 1);
  assert.equal(committedCompletions(started, final, "online").length, 2);
});

test("first-place-only emits first place and completion together on the winning move", () => {
  const lobby = createGame("FIRSTWIN", "Host", 4, "seat-0");
  for (let i = 1; i < 4; i++) join(lobby, `Name ${i}`, `seat-${i}`);
  applyAction(lobby, "seat-0", { type: "first_place_wins", firstPlaceWins: true });
  const playing = applyAction(lobby, "seat-0", { type: "start" });
  const final = finish(playing, 2);
  assert.equal(final.status, "finished");
  assert.deepEqual(committedCompletions(playing, final, "online"), [
    { name: "ludi_first_place", player_count: 4, mode: "online", has_cpu: false, outcome: "normal" },
    { name: "ludi_game_completed", player_count: 4, mode: "online", has_cpu: false, outcome: "normal" },
  ]);
});
