export type QuarterTurn = "clockwise" | "counterclockwise";

export const ROTATED_IMAGE_MIME_TYPE = "image/jpeg";
export const JPEG_QUALITY = 0.96;

/** Decode the unchanged original (including EXIF orientation) and encode the final JPEG once. */
export async function rotateImageBlob(blob: Blob, turns: number | QuarterTurn): Promise<Blob> {
  if (typeof createImageBitmap !== "function") {
    throw new Error("مرورگر این فرمت تصویر را برای چرخش پشتیبانی نمی‌کند");
  }

  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
    if (!bitmap.width || !bitmap.height) throw new Error("ابعاد تصویر معتبر نیست");

    const canvas = document.createElement("canvas");
    const quarters = typeof turns === "number" ? ((turns % 4) + 4) % 4 : turns === "clockwise" ? 1 : 3;
    const angle = (quarters === 3 ? -1 : quarters) * Math.PI / 2;
    const swapsDimensions = quarters % 2 === 1;
    canvas.width = swapsDimensions ? bitmap.height : bitmap.width;
    canvas.height = swapsDimensions ? bitmap.width : bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("پردازش تصویر در این مرورگر در دسترس نیست");

    // White matte makes transparent PNG pixels legible in the JPEG result.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(angle);
    context.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);

    const output = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error("ساخت تصویر چرخیده ناموفق بود"));
      }, ROTATED_IMAGE_MIME_TYPE, JPEG_QUALITY);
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
