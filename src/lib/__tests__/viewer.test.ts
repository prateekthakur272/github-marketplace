import { describe, expect, it } from 'vitest';
import { constrain, FIT, MAX_SCALE, zoomAt } from '../viewer';

const image = { w: 400, h: 800 };
const stage = { w: 1000, h: 800 };

describe('image viewer zoom', () => {
  it('returns to a centred fit at 1x or below', () => {
    expect(constrain({ scale: 0.4, x: 50, y: 50 }, image, stage)).toEqual(FIT);
  });

  it('caps the scale', () => {
    expect(zoomAt(FIT, 99, 0, 0, image, stage).scale).toBe(MAX_SCALE);
  });

  it('keeps the point under the cursor still', () => {
    // At 4x there is room to pan on both axes, so nothing is clamped.
    expect(zoomAt(FIT, 4, 100, 100, image, stage)).toEqual({ scale: 4, x: -300, y: -300 });
  });

  it('does not pan along an axis where the image still fits', () => {
    expect(constrain({ scale: 2, x: 500, y: 9999 }, image, stage)).toEqual({ scale: 2, x: 0, y: 400 });
  });
});
