import { describe, expect, it } from "vitest";
import { clampImageTransform, transformForPinch } from "./imageViewerGesture";

describe("image viewer gesture geometry", () => {
  const viewport = { width: 400, height: 300 };
  const image = { width: 800, height: 600 };

  it("keeps the image point under the pinch midpoint stationary while scaling", () => {
    const start = { scale: 1, x: 0, y: 0 };
    const next = transformForPinch(start, { x: 150, y: 100 }, { x: 160, y: 105 }, 100, 200, viewport, image);
    expect(next.scale).toBe(2);
    // Project the original image-space anchor back to the viewport.
    const anchorX = (150 - viewport.width / 2 - start.x) / start.scale;
    const anchorY = (100 - viewport.height / 2 - start.y) / start.scale;
    expect(viewport.width / 2 + next.x + anchorX * next.scale).toBeCloseTo(160);
    expect(viewport.height / 2 + next.y + anchorY * next.scale).toBeCloseTo(105);
  });

  it("limits zoom to 100%-400% and clamps pan to rendered image edges", () => {
    expect(clampImageTransform({ scale: 0.2, x: 80, y: 90 }, viewport, image)).toEqual({ scale: 1, x: 0, y: 0 });
    expect(clampImageTransform({ scale: 8, x: 5000, y: -5000 }, viewport, image)).toEqual({ scale: 4, x: 1400, y: -1050 });
    expect(clampImageTransform({ scale: 2, x: 900, y: -900 }, viewport, image)).toEqual({ scale: 2, x: 600, y: -450 });
  });

  it("bounds pan on an axis when the displayed image is smaller than its viewport", () => {
    expect(clampImageTransform({ scale: 2, x: 50, y: 500 }, viewport, { width: 100, height: 400 })).toEqual({ scale: 2, x: 0, y: 250 });
  });
});
