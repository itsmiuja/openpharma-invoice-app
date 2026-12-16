// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { rotateImageBlob, ROTATED_IMAGE_MIME_TYPE } from "./rotateImage";

afterEach(() => vi.unstubAllGlobals());

describe("rotateImageBlob", () => {
  it.each([
    ["clockwise", Math.PI / 2],
    ["counterclockwise", -Math.PI / 2],
  ] as const)("bakes a %s quarter turn into canvas pixels", async (turn, angle) => {
    const bitmap = { width: 3, height: 2, close: vi.fn() } as unknown as ImageBitmap;
    const createBitmap = vi.fn().mockResolvedValue(bitmap);
    vi.stubGlobal("createImageBitmap", createBitmap);
    const context = { translate: vi.fn(), rotate: vi.fn(), drawImage: vi.fn(), fillRect: vi.fn(), fillStyle: "" };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const output = new Blob(["rotated"], { type: ROTATED_IMAGE_MIME_TYPE });
    const canvases: HTMLCanvasElement[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, callback) {
      canvases.push(this);
      callback(output);
    });

    const result = await rotateImageBlob(new Blob(["source"], { type: "image/jpeg" }), turn);

    expect(createBitmap).toHaveBeenCalledWith(expect.any(Blob), { imageOrientation: "from-image" });
    expect(context.rotate).toHaveBeenCalledWith(angle);
    expect(context.drawImage).toHaveBeenCalledWith(bitmap, -bitmap.width / 2, -bitmap.height / 2);
    expect(canvases[0]?.width).toBe(2);
    expect(canvases[0]?.height).toBe(3);
    expect(context.translate).toHaveBeenCalledWith(1, 1.5);
    expect(context.fillRect).toHaveBeenCalledWith(0, 0, 2, 3);
    expect(result).toBe(output);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });

  it("rejects decode failures and releases the bitmap when available", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("unsupported format")));
    await expect(rotateImageBlob(new Blob(["bad"]), "clockwise")).rejects.toThrow("فرمت تصویر توسط مرورگر پشتیبانی نمی‌شود");
  });

  it("rejects an unavailable 2D canvas context", async () => {
    const bitmap = { width: 2, height: 1, close: vi.fn() } as unknown as ImageBitmap;
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    await expect(rotateImageBlob(new Blob(["source"]), "clockwise")).rejects.toThrow("پردازش تصویر");
    expect(bitmap.close).toHaveBeenCalledOnce();
  });
});
