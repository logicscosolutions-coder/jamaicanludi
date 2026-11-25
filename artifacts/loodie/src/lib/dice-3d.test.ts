import assert from 'node:assert/strict';
import test from 'node:test';
import { CUBE_FACES, faceUpRotation } from './dice-3d.ts';

test('opposite cube faces add up to seven', () => {
  assert.equal(CUBE_FACES.front + CUBE_FACES.back, 7);
  assert.equal(CUBE_FACES.top + CUBE_FACES.bottom, 7);
  assert.equal(CUBE_FACES.left + CUBE_FACES.right, 7);
});

test('every result face points toward the camera, even after free Z spin', () => {
  const normals = [[0,0,1], [0,-1,0], [1,0,0], [-1,0,0], [0,1,0], [0,0,-1]];
  normals.forEach(([x,y,z], index) => {
    const rotation = faceUpRotation(index + 1);
    const rx = rotation.rx * Math.PI / 180, ry = rotation.ry * Math.PI / 180;
    const xx = x * Math.cos(ry) + z * Math.sin(ry);
    const zz = -x * Math.sin(ry) + z * Math.cos(ry);
    const yy = y * Math.cos(rx) - zz * Math.sin(rx);
    const finalZ = y * Math.sin(rx) + zz * Math.cos(rx);
    assert.ok(Math.abs(xx) < 1e-9 && Math.abs(yy) < 1e-9);
    assert.ok(Math.abs(finalZ - 1) < 1e-9);
  });
});

test('invalid result values fail instead of displaying a different number', () => {
  for (const value of [0, 7, 1.5, NaN]) assert.throws(() => faceUpRotation(value), /Invalid die/);
});
