export type QuarterTurn = "clockwise" | "counterclockwise";

export const ROTATED_IMAGE_MIME_TYPE = "image/png";

/**
 * Decode with the browser's EXIF-aware image orientation, then bake the
 * requested quarter-turn into a fresh PNG. PNG avoids cumulative JPEG
 * re-encoding losses when the user rotates the same attachment repeatedly.
 */
export async function rotateImageBlob(blob: Blob, turn: QuarterTurn): Promise<Blob> {
  if (typeof createImageBitmap !== "function") {
    throw new Error("مرورگر این فرمت تصویر را برای چرخش پشتیبانی نمی‌کند");
  }

  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
    if (!bitmap.width || !bitmap.height) throw new Error("ابعاد تصویر معتبر نیست");

    const canvas = document.createElement("canvas");
    const clockwise = turn === "clockwise";
    canvas.width = bitmap.height;
    canvas.height = bitmap.width;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("پردازش تصویر در این مرورگر در دسترس نیست");

    if (clockwise) {
      context.translate(canvas.width, 0);
      context.rotate(Math.PI / 2);
    } else {
      context.translate(0, canvas.height);
      context.rotate(-Math.PI / 2);
    }
    context.drawImage(bitmap, 0, 0);

    const output = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error("ساخت تصویر چرخیده ناموفق بود"));
      }, ROTATED_IMAGE_MIME_TYPE);
    });
    if (output.size === 0) throw new Error("تصویر خروجی خالی است");
    return output;
  } catch (cause) {
    if (cause instanceof Error && ["ابعاد تصویر معتبر نیست", "پردازش تصویر در این مرورگر در دسترس نیست", "ساخت تصویر چرخیده ناموفق بود", "تصویر خروجی خالی است"].includes(cause.message)) {
      throw cause;
    }
    throw new Error("فرمت تصویر توسط مرورگر پشتیبانی نمی‌شود یا خواندن و چرخاندن آن ناموفق بود");
  } finally {
    bitmap?.close();
  }
}
