import { Unzip, UnzipInflate, UnzipPassThrough } from "fflate";

export const MAX_REFERENCE_ZIP_BYTES = 120 * 1024 * 1024;
export const MAX_REFERENCE_DB_BYTES = 200 * 1024 * 1024;
export type ExtractedSqlite = { name: string; bytes: Uint8Array };

export function extractSqliteFromZip(buffer: ArrayBuffer, onProgress?: (value: number) => void): Promise<ExtractedSqlite> {
  if (buffer.byteLength < 4 || buffer.byteLength > MAX_REFERENCE_ZIP_BYTES) return Promise.reject(new Error("حجم ZIP باید کمتر از 120 مگابایت باشد."));
  const signature = new Uint8Array(buffer, 0, 4);
  if (signature[0] !== 0x50 || signature[1] !== 0x4b) return Promise.reject(new Error("فایل انتخاب‌شده ZIP معتبر نیست."));
  return new Promise((resolve, reject) => {
    const candidates: ExtractedSqlite[] = [];
    let totalExpanded = 0;
    let finished = false;
    const fail = (message: string) => { if (!finished) { finished = true; reject(new Error(message)); } };
    const done = () => {
      if (finished) return;
      finished = true;
      if (!candidates.length) reject(new Error("فایل SQLite با پسوند .sqlite، .sqlite3 یا .db در ZIP پیدا نشد."));
      else if (candidates.length > 1) reject(new Error("ZIP بیش از یک فایل SQLite دارد؛ لطفاً فقط یک دیتابیس در آرشیو قرار دهید."));
      else {
        const bytes = candidates[0].bytes;
        if (bytes.length < 100 || String.fromCharCode(...bytes.subarray(0, 15)) !== "SQLite format 3" || bytes[15] !== 0) reject(new Error("فایل موجود در ZIP ساختار SQLite معتبر ندارد."));
        else resolve(candidates[0]);
      }
    };
    const unzip = new Unzip((file) => {
      const name = file.name.replace(/\\/g, "/");
      if (name.startsWith("/") || /^[A-Za-z]:/.test(name) || name.split("/").includes("..")) {
        file.terminate();
        fail("مسیر ناامن در ZIP شناسایی شد.");
        return;
      }
      if (name.endsWith("/") || !/\.(sqlite|sqlite3|db)$/i.test(name)) return;
      const chunks: Uint8Array[] = [];
      let size = 0;
      file.ondata = (error, chunk, final) => {
        if (error) { fail("استخراج ZIP ناموفق بود؛ از سالم بودن آرشیو مطمئن شوید."); return; }
        size += chunk.length;
        totalExpanded += chunk.length;
        if (size > MAX_REFERENCE_DB_BYTES || totalExpanded > MAX_REFERENCE_DB_BYTES) {
          file.terminate();
          fail("حجم دیتابیس استخراج‌شده از سقف 200 مگابایت بیشتر است.");
          return;
        }
        chunks.push(chunk);
        if (final) {
          const bytes = new Uint8Array(size);
          let offset = 0;
          for (const piece of chunks) { bytes.set(piece, offset); offset += piece.length; }
          candidates.push({ name: name.split("/").pop() || name, bytes });
          onProgress?.(Math.min(65, 15 + Math.round((size / MAX_REFERENCE_DB_BYTES) * 50)));
          if (candidates.length > 1) fail("ZIP بیش از یک فایل SQLite دارد؛ لطفاً فقط یک دیتابیس در آرشیو قرار دهید.");
        }
      };
      try { file.start(); } catch { fail("روش فشرده‌سازی ZIP پشتیبانی نمی‌شود."); }
    });
    unzip.register(UnzipInflate);
    unzip.register(UnzipPassThrough);
    try { unzip.push(new Uint8Array(buffer), true); setTimeout(done, 0); }
    catch { fail("فایل ZIP خراب یا ناقص است."); }
  });
}
