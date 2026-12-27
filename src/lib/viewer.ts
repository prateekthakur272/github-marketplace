// Zoom and pan math for the image viewer. Offsets are in CSS pixels from the
// centre of the stage, matching `translate(x, y) scale(scale)`.

export interface View {
  scale: number;
  x: number;
  y: number;
}
export interface Size {
  w: number;
  h: number;
}

export const FIT: View = { scale: 1, x: 0, y: 0 };
export const MAX_SCALE = 5;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Keeps the scale in range and stops the image being dragged off the stage. */
export function constrain(v: View, image: Size, stage: Size): View {
  const scale = clamp(v.scale, 1, MAX_SCALE);
  if (scale === 1) return FIT;
  const maxX = Math.max(0, (image.w * scale - stage.w) / 2);
  const maxY = Math.max(0, (image.h * scale - stage.h) / 2);
  return { scale, x: clamp(v.x, -maxX, maxX), y: clamp(v.y, -maxY, maxY) };
}

/** Zooms to `scale`, keeping the image point under (px, py) where it is. */
export function zoomAt(v: View, scale: number, px: number, py: number, image: Size, stage: Size): View {
  const next = clamp(scale, 1, MAX_SCALE);
  const k = next / v.scale;
  return constrain({ scale: next, x: px - (px - v.x) * k, y: py - (py - v.y) * k }, image, stage);
}
