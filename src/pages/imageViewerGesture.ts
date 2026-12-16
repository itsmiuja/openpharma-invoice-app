export interface Point {
  x: number;
  y: number;
}

export interface ImageTransform extends Point {
  scale: number;
}

export interface ImageBounds {
  width: number;
  height: number;
}

export const MIN_IMAGE_SCALE = 1;
export const MAX_IMAGE_SCALE = 4;

export function distanceBetween(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function clampImageTransform(
  transform: ImageTransform,
  viewport: ImageBounds,
  image: ImageBounds,
): ImageTransform {
  const scale = Math.max(MIN_IMAGE_SCALE, Math.min(MAX_IMAGE_SCALE, transform.scale));
  if (scale === MIN_IMAGE_SCALE) return { scale, x: 0, y: 0 };
  const maxX = Math.max(0, (image.width * scale - viewport.width) / 2);
  const maxY = Math.max(0, (image.height * scale - viewport.height) / 2);
  return {
    scale,
    x: Math.max(-maxX, Math.min(maxX, transform.x)),
    y: Math.max(-maxY, Math.min(maxY, transform.y)),
  };
}

/** Keep the image point under the initial pinch midpoint under the moving midpoint. */
export function transformForPinch(
  start: ImageTransform,
  startCenter: Point,
  currentCenter: Point,
  startDistance: number,
  currentDistance: number,
  viewport: ImageBounds,
  image: ImageBounds,
): ImageTransform {
  const scale = Math.max(MIN_IMAGE_SCALE, Math.min(MAX_IMAGE_SCALE,
    start.scale * currentDistance / Math.max(1, startDistance)));
  const anchorX = (startCenter.x - viewport.width / 2 - start.x) / start.scale;
  const anchorY = (startCenter.y - viewport.height / 2 - start.y) / start.scale;
  return clampImageTransform({
    scale,
    x: currentCenter.x - viewport.width / 2 - anchorX * scale,
    y: currentCenter.y - viewport.height / 2 - anchorY * scale,
  }, viewport, image);
}
