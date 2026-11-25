import assert from 'node:assert/strict';
import test from 'node:test';
import { groupBoardMoves } from './board-moves.ts';

test('board targets retain exact legal moves and dice labels', () => {
  const moves = [{piece: 2, dice: [0], destination: 6}, {piece: 2, dice: [1], destination: 3}];
  const groups = groupBoardMoves(moves, [6, 3]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].label, '6');
  assert.equal(groups[0].moves[0], moves[0]);
  assert.equal(groups[1].destination, 3);
});

test('one endpoint preserves different dice orders for intermediate captures', () => {
  const moves = [{piece: 0, dice: [0, 1], destination: 12}, {piece: 0, dice: [1, 0], destination: 12}];
  const groups = groupBoardMoves(moves, [6, 3]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].label, '9');
  assert.deepEqual(groups[0].moves, moves);
});

test('identical dice values do not create duplicate target choices', () => {
  const moves = [{piece: 0, dice: [0], destination: 5}, {piece: 0, dice: [1], destination: 5},
    {piece: 0, dice: [0, 1], destination: 8}, {piece: 0, dice: [1, 0], destination: 8}];
  const groups = groupBoardMoves(moves, [3, 3]);
  assert.equal(groups[0].moves.length, 1);
  assert.equal(groups[1].moves.length, 1);
  assert.equal(groups[1].label, '3+3');
  assert.equal(moves.length, 4);
  assert.deepEqual(groupBoardMoves([], [3, 3]), []);
});
