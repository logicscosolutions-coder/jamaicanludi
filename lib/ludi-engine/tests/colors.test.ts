import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, COLORS, colorIdentity, cornerColors, createGame, GameError, join, publicGame } from "../src/index.ts";

test("seated humans choose their own available colour without changing seats or names", () => {
  const game = createGame("COLOR", "Host", 4, "host", "Jamaica");
  join(game, "Friend", "friend", "Trinidad");
  const before = structuredClone(game.players);
  applyAction(game, "friend", { type: "color", color: COLORS[3] });
  assert.deepEqual(game.players, before.map((p, i) => i === 1 ? { ...p, color: COLORS[3] } : p));
  assert.equal(publicGame(game, "friend").players[1].color, COLORS[3]);
  const events = game.events.length;
  applyAction(game, "friend", { type: "color", color: COLORS[3] });
  assert.equal(game.events.length, events, "repeated own selection is idempotent");
});

test("duplicate and stale colour claims fail clearly without overwriting the winner", () => {
  const game = createGame("COLOR", "Host", 4, "host");
  join(game, "Friend", "friend");
  applyAction(game, "host", { type: "color", color: COLORS[2] });
  const before = structuredClone(game);
  assert.throws(() => applyAction(game, "friend", { type: "color", color: COLORS[2] }),
    (e: unknown) => e instanceof GameError && e.status === 409 && /already taken/.test(e.message));
  assert.deepEqual(game, before);
  applyAction(game, "friend", { type: "color", color: COLORS[0] });
  join(game, "Third", "third");
  assert.equal(new Set(game.players.map(p => colorIdentity(p.color))).size, 3);
});

test("every preferred colour can be created, joined and selected at every supported size", () => {
  for (const capacity of [2, 3, 4, 5, 6]) {
    for (const color of COLORS) {
      const game = createGame("COLOR", "Host", capacity, "host", "", color);
      assert.equal(game.players[0].color, color);
      join(game, "Friend", "friend", "", color);
      assert.notEqual(game.players[1].color, color, "taken preferences never displace another player");
      const available = COLORS.find(candidate => !game.players.some(p => p.color === candidate))!;
      applyAction(game, "friend", { type: "color", color: available });
      applyAction(game, "host", { type: "color", color: color });
      assert.equal(game.players[1].color, available);
      assert.equal(publicGame(game, "friend").players[0].color, color);
      const fresh = createGame("JOIN", "Host", capacity, "host", "", available);
      join(fresh, "Friend", "friend", "", color);
      assert.equal(fresh.players[1].color, color);
    }
  }
});

test("all ten corner colours are available across 2–6 player tables", () => {
  for (let capacity = 2; capacity <= 6; capacity++) {
    const game = createGame("COLOR", "Host", capacity, "host");
    assert.equal(cornerColors(capacity).length, 10);
    applyAction(game, "host", { type: "color", color: COLORS[9] });
    assert.equal(game.players[0].color, COLORS[9]);
    for (let i = 1; i < capacity; i++) join(game, `Friend ${i}`, `friend-${i}`);
    assert.equal(new Set(game.players.map(p => colorIdentity(p.color))).size, capacity);
    assert.ok(game.players.every(p => cornerColors(capacity).some(color => color === p.color)));
  }
});

test("unseated guests and CPUs cannot choose colours or target someone else's corner", () => {
  const game = createGame("COLOR", "Host", 4, "host");
  applyAction(game, "host", { type: "add_cpu" });
  const cpu = game.players[1];
  const before = structuredClone(game);
  assert.throws(() => applyAction(game, "outsider", { type: "color", color: COLORS[2] }), /Join/);
  assert.throws(() => applyAction(game, "host", { type: "color", color: COLORS[2], playerId: cpu.id }), /own corner/);
  assert.throws(() => applyAction(game, game.members[cpu.id], { type: "color", color: COLORS[2] }), /own corner/);
  for (const color of [undefined, "", "red", "#ffffff", "<script>"]) {
    assert.throws(() => applyAction(game, "host", { type: "color", color }), /palette/);
  }
  assert.deepEqual(game, before);
});

test("start freezes colour choices, rematch allows them, and corner naming stays available", () => {
  const game = createGame("COLOR", "Host", 4, "host");
  join(game, "Friend", "friend");
  applyAction(game, "host", { type: "start" });
  const before = game.players.map(p => p.color);
  assert.throws(() => applyAction(game, "host", { type: "color", color: COLORS[2] }), /before the game/);
  applyAction(game, "friend", { type: "corner", cornerName: "New corner" });
  assert.equal(game.players[1].cornerName, "New corner");
  game.status = "finished";
  assert.throws(() => applyAction(game, "friend", { type: "color", color: COLORS[3] }), /before the game/);
  assert.deepEqual(game.players.map(p => p.color), before);
  applyAction(game, "host", { type: "rematch" });
  applyAction(game, "friend", { type: "color", color: COLORS[3] });
  assert.equal(game.players[1].color, COLORS[3]);
});

test("legacy blue reserves black without rewriting saved identities or creating duplicate CPUs", () => {
  const game = createGame("COLOR", "Host", 4, "host");
  game.players[0].color = "#3480ce";
  assert.throws(() => applyAction(game, "host", { type: "color", color: "#123456" }), /palette/);
  join(game, "Friend", "friend");
  assert.throws(() => applyAction(game, "friend", { type: "color", color: COLORS[3] }), /already taken/);
  applyAction(game, "host", { type: "add_cpu" });
  applyAction(game, "host", { type: "add_cpu" });
  assert.equal(game.players[0].color, "#3480ce");
  assert.equal(new Set(game.players.map(p => colorIdentity(p.color))).size, 4);
});

test("released colours can be claimed by humans, joins, and CPUs", () => {
  const game = createGame("COLOR", "Host", 2, "host");
  applyAction(game, "host", { type: "color", color: COLORS[3] });
  applyAction(game, "host", { type: "add_cpu" });
  assert.equal(game.players[1].color, COLORS[0]);
  applyAction(game, "host", { type: "remove_cpu", playerId: game.players[1].id });
  join(game, "Friend", "friend");
  assert.equal(game.players[1].color, COLORS[0]);
  applyAction(game, "friend", { type: "leave" });
  applyAction(game, "host", { type: "color", color: COLORS[0] });
  assert.equal(game.players[0].color, COLORS[0]);
});
