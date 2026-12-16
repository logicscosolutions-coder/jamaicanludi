import { z } from 'zod';
import { applyAction, type Game } from '@workspace/ludi-engine';
import { reportInvitationEvent } from './invitation-analytics';

export const PRACTICE_KEY = 'loodie:practice:v1';
export const ROOMS_KEY = 'loodie:rooms:v1';
export const DRAFT_ROOMS_KEY = 'loodie:draft-rooms:v1';
export const PRACTICE_HUMAN = 'demo-human';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const number = z.number().int().nonnegative();
const player = z.object({
  id: z.string().min(1).max(80), name: z.string().min(1).max(24),
  cornerName: z.string().max(24).optional(), color: z.string().regex(/^#[a-f0-9]{6}$/i),
  pieces: z.array(z.number().int().min(-1).max(135)).length(4),
  homeUnlocked: z.boolean(), isCpu: z.boolean().optional(),
  cpuDifficulty: z.enum(['easy', 'standard', 'hard']).optional(),
}).strict();
const snapshot = z.object({
  code: z.literal('PRACTICE'), capacity: z.number().int().min(2).max(4),
  status: z.enum(['playing', 'finished']), hostId: z.string(),
  players: z.array(player).min(2).max(4), turnIndex: number,
  dice: z.array(z.number().int().min(1).max(6)).max(2),
  remainingDice: z.array(z.number().int().min(0).max(1)).max(2),
  events: z.array(z.object({
    id: z.string().min(1).max(100), text: z.string().max(500),
    kind: z.enum(['kill', 'block', 'heaven', 'win']).optional(),
    actorId: z.string().optional(), targetId: z.string().optional(),
    piece: z.number().int().min(0).max(3).optional(),
  }).strict()).max(40),
  trackLength: z.number().int(), winnerId: z.string().nullable(),
  finishOrder: z.array(z.string()).max(4).optional(),
  extraTurn: z.boolean(), openingRolls: z.array(z.number().int().min(1).max(6)).max(10),
  turnSeconds: z.union([z.literal(0), z.literal(60)]),
  homeEntranceBlock: z.boolean().optional(), firstPlaceWins: z.boolean().optional(),
  pausedRemainingMs: number.max(60_000).nullable(),
  cpuPausedRemainingMs: number.max(60_000).optional(),
  revision: number, turnSerial: number,
}).strict().superRefine((s, ctx) => {
  const ids = new Set(s.players.map(p => p.id));
  const order = s.finishOrder;
  const badOrder = order !== undefined && (
    new Set(order).size !== order.length || order.some(id => !ids.has(id)) ||
    (order[0] ?? null) !== s.winnerId ||
    (s.status === 'playing' && (order.length >= s.players.length - 1 || order.includes(s.players[s.turnIndex]?.id))) ||
     (s.status === 'finished' && order.length !== s.players.length && !(s.firstPlaceWins === true && order.length === 1)) ||
    s.players.some(p => p.pieces.every(v => v === s.trackLength + 5) && !order.includes(p.id)) ||
    order.some((id, i) => !(s.status === 'finished' && i === s.players.length - 1) &&
      !s.players.find(p => p.id === id)?.pieces.every(p => p === s.trackLength + 5))
  );
  if (s.players.length !== s.capacity || s.trackLength !== Math.max(4, s.capacity) * 13 ||
    s.hostId !== s.players[0]?.id || s.turnIndex >= s.players.length ||
    ids.size !== s.players.length || s.players[0]?.isCpu ||
    s.players.slice(1).some(p => !p.isCpu) ||
    s.players.some(p => p.pieces.some(v => v > s.trackLength + 5)) ||
    new Set(s.remainingDice).size !== s.remainingDice.length ||
    s.remainingDice.some(i => i >= s.dice.length) ||
    (s.dice.length !== 0 && s.dice.length !== 2) ||
    (s.winnerId !== null && !ids.has(s.winnerId)) ||
    badOrder ||
    (s.status === 'playing' && s.winnerId !== null && !order?.length) ||
    (s.status === 'finished' && (!s.winnerId || !s.players.find(p => p.id === s.winnerId)?.pieces.every(p => p === s.trackLength + 5)))) {
    ctx.addIssue({ code: 'custom', message: 'Inconsistent practice save' });
  }
});
const envelope = z.object({ version: z.literal(1), savedAt: number, writeId: z.string().optional(), state: snapshot }).strict();
export type PracticeRead =
  | { kind: 'none'; raw: null }
  | { kind: 'saved'; game: Game; savedAt: number; raw: string }
  | { kind: 'invalid'; message: string; raw: string }
  | { kind: 'error'; message: string; raw?: undefined };

export function decodePractice(raw: string): { game: Game; savedAt: number } {
  if (raw.length > 100_000) throw new Error('Practice save is too large.');
  const { state, savedAt } = envelope.parse(JSON.parse(raw));
  const game: Game = {
    ...state, members: Object.fromEntries(state.players.map((p, i) => [p.id, i === 0 ? PRACTICE_HUMAN : `demo-bot-${i}`])),
    departed: [], paused: state.status === 'playing', pausedBy: state.status === 'playing' ? state.hostId : null,
    turnDeadline: null,
  };
  return { game, savedAt };
}
export function readPractice(store?: Store): PracticeRead {
  let raw: string | null;
  try { raw = (store ?? window.localStorage).getItem(PRACTICE_KEY); }
  catch { return { kind: 'error', message: 'This browser is blocking saved-game storage. Practice cannot be restored or saved here.' }; }
  if (raw === null) return { kind: 'none', raw };
  try { return { kind: 'saved', ...decodePractice(raw), raw }; }
  catch { return { kind: 'invalid', raw, message: 'This saved game is unreadable or uses more than four players. It has not been deleted. You can discard just this save to start again.' }; }
}
export function savePractice(source: Game, store?: Store, now = Date.now()): Game {
  if (source.code !== 'PRACTICE' || source.members[source.players[0]?.id] !== PRACTICE_HUMAN ||
    source.players.slice(1).some((p, i) => source.members[p.id] !== `demo-bot-${i + 1}`)) {
    throw new Error('Only isolated practice games can be saved on this device.');
  }
  const game = structuredClone(source);
  if (game.status === 'playing' && !game.paused) applyAction(game, PRACTICE_HUMAN, { type: 'pause' }, now);
  // Explicit allowlist: never serialize guest/member credentials or CPU identities.
  const state = {
    code: game.code, capacity: game.capacity, status: game.status, hostId: game.hostId,
    players: game.players, turnIndex: game.turnIndex, dice: game.dice, remainingDice: game.remainingDice,
    events: game.events, trackLength: game.trackLength, winnerId: game.winnerId,
    finishOrder: game.finishOrder,
    extraTurn: game.extraTurn, openingRolls: game.openingRolls, turnSeconds: game.turnSeconds ?? 0,
    ...(game.homeEntranceBlock === undefined ? {} : { homeEntranceBlock: game.homeEntranceBlock }),
    ...(game.firstPlaceWins === undefined ? {} : { firstPlaceWins: game.firstPlaceWins }),
    pausedRemainingMs: game.pausedRemainingMs ?? null, cpuPausedRemainingMs: game.cpuPausedRemainingMs,
    revision: game.revision ?? 0, turnSerial: game.turnSerial ?? 0,
  };
  const raw = JSON.stringify(envelope.parse({ version: 1, savedAt: now, writeId: crypto.randomUUID(), state }));
  try { (store ?? window.localStorage).setItem(PRACTICE_KEY, raw); }
  catch (error) { reportInvitationEvent('ludi_practice_save', 'storage_failure'); throw error; }
  reportInvitationEvent('ludi_practice_save', 'success');
  return decodePractice(raw).game;
}
export function discardPractice(store?: Store) { (store ?? window.localStorage).removeItem(PRACTICE_KEY); }

export async function discardPracticeSafely(expected: string | null, store?: Store, locks?: Pick<LockManager, 'request'>) {
  const manager = locks ?? navigator.locks;
  if (!manager) throw new Error('This browser cannot safely coordinate practice saves across tabs.');
  const storage = store ?? window.localStorage;
  await manager.request(PRACTICE_KEY, () => {
    if (storage.getItem(PRACTICE_KEY) !== expected) throw new PracticeConflict();
    discardPractice(storage);
  });
}

export class PracticeConflict extends Error {
  constructor() { super('Another tab changed the practice save.'); }
}

// The raw envelope is the compare token, including a unique write ID. Revisions
// alone cannot distinguish two branches, replacements, or identical clock times.
// Web Locks make the comparison + localStorage write atomic across same-origin tabs.
export function practiceSession(initial: string | null | undefined, store?: Store, locks?: Pick<LockManager, 'request'> | null) {
  let expected = initial;
  const storage = () => store ?? window.localStorage;
  return {
    changed() { return expected !== storage().getItem(PRACTICE_KEY); },
    adopt(raw: string | null) { expected = raw; },
    async save(game: Game, replace = false): Promise<Game> {
      const manager = locks === undefined ? navigator.locks : locks;
      if (!manager) throw new Error('This browser cannot safely coordinate practice saves across tabs.');
      const compared = replace ? storage().getItem(PRACTICE_KEY) : expected;
      return manager.request(PRACTICE_KEY, () => {
        const current = storage().getItem(PRACTICE_KEY);
        if (current !== compared) throw new PracticeConflict();
        const paused = savePractice(game, storage());
        expected = storage().getItem(PRACTICE_KEY);
        return paused;
      });
    },
  };
}

const codesSchema = z.object({ version: z.literal(1), codes: z.array(z.string().regex(/^[A-Z0-9]{6}$/)).max(32) }).strict();
export function readRooms(store?: Store): { codes: string[]; error?: string } {
  try {
    const raw = (store ?? window.localStorage).getItem(ROOMS_KEY);
    if (raw === null) return { codes: [] };
    return { codes: [...new Set(codesSchema.parse(JSON.parse(raw)).codes)] };
  } catch { return { codes: [], error: 'Room shortcuts cannot be read. Existing shortcuts have not been replaced. Browser storage may be blocked or unreadable.' }; }
}
export function rememberRoom(code: string, store?: Store) {
  const current = readRooms(store);
  if (current.error) throw new Error(current.error);
  if (current.codes.includes(code)) return;
  const next = codesSchema.parse({ version: 1, codes: [code, ...current.codes] });
  (store ?? window.localStorage).setItem(ROOMS_KEY, JSON.stringify(next));
}
export function forgetRoom(code: string, store?: Store) {
  const current = readRooms(store);
  if (current.error) throw new Error(current.error);
  (store ?? window.localStorage).setItem(ROOMS_KEY, JSON.stringify({ version: 1, codes: current.codes.filter(c => c !== code) }));
}
export function readDraftRooms(store?: Store): { codes: string[]; error?: string } {
  try {
    const raw = (store ?? window.localStorage).getItem(DRAFT_ROOMS_KEY);
    if (raw === null) return { codes: [] };
    return { codes: [...new Set(codesSchema.parse(JSON.parse(raw)).codes)] };
  } catch { return { codes: [], error: 'Draughts shortcuts cannot be read. Browser storage may be blocked or unreadable.' }; }
}
export function rememberDraftRoom(code: string, store?: Store) {
  const normalized = code.trim().toUpperCase();
  const current = readDraftRooms(store);
  if (current.error) throw new Error(current.error);
  if (current.codes.includes(normalized)) return;
  const next = codesSchema.parse({ version: 1, codes: [normalized, ...current.codes].slice(0, 32) });
  (store ?? window.localStorage).setItem(DRAFT_ROOMS_KEY, JSON.stringify(next));
}
export function forgetDraftRoom(code: string, store?: Store) {
  const normalized = code.trim().toUpperCase();
  const current = readDraftRooms(store);
  if (current.error) throw new Error(current.error);
  (store ?? window.localStorage).setItem(DRAFT_ROOMS_KEY, JSON.stringify({ version: 1, codes: current.codes.filter(c => c !== normalized) }));
}
export function playerName() {
  try { return window.localStorage.getItem('loodie:name') ?? ''; } catch { return ''; }
}
