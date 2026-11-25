/** Fixed cube layout; opposite faces always add up to seven. */
export const CUBE_FACES = { front: 1, back: 6, right: 3, left: 4, top: 2, bottom: 5 } as const;

/** Rotate the result face toward the viewer before the camera tilt. */
export function faceUpRotation(value: number): { rx: number; ry: number } {
  switch (value) {
    case 1: return { rx: 0, ry: 0 };
    case 6: return { rx: 0, ry: 180 };
    case 3: return { rx: 0, ry: -90 };
    case 4: return { rx: 0, ry: 90 };
    case 2: return { rx: -90, ry: 0 };
    case 5: return { rx: 90, ry: 0 };
    default: throw new Error(`Invalid die value ${value}`);
  }
}
