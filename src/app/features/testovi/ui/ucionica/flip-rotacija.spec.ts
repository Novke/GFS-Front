import { describe, expect, it } from 'vitest';

import { pomakFlip } from './flip-rotacija';

const r = (left: number, top: number, width = 100, height = 50) => ({ left, top, width, height });

describe('učionica: glatka rotacija (FLIP)', () => {
  it('pomak vodi iz novog položaja nazad u stari, sa razmerom veličine', () => {
    expect(pomakFlip(r(10, 20), r(110, 220, 50, 100))).toEqual({ dx: -100, dy: -200, sx: 2, sy: 0.5 });
  });

  it('bez pomaka i bez promene veličine nema animacije', () => {
    expect(pomakFlip(r(10, 20), r(10.2, 20))).toBeNull();
  });

  it('element bez veličine posle promene (sakriven) se ne animira', () => {
    expect(pomakFlip(r(10, 20), r(0, 0, 0, 0))).toBeNull();
  });
});
