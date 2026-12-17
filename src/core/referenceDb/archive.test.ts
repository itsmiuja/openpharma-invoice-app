import { describe, expect, it } from "vitest";
import { strToU8, Zip, ZipDeflate, ZipPassThrough } from "fflate";
import { extractSqliteFromZip } from "./archive";

const sqliteHeader = () => {
  const bytes = new Uint8Array(128);
  bytes.set(strToU8("SQLite format 3"), 0);
  bytes[15] = 0;
  bytes[16] = 1;
  return bytes;
};
const archive = (entries: Record<string, Uint8Array>, mode: "deflate" | "store" = "deflate") => new Promise<ArrayBuffer>((resolve, reject) => {
  const chunks: Uint8Array[] = [];
  const zip = new Zip((error, chunk, final) => {
    if (error) { reject(error); return; }
    chunks.push(chunk);
    if (final) {
      const size = chunks.reduce((sum, part) => sum + part.length, 0);
      const output = new Uint8Array(size);
      let offset = 0;
      for (const chunkPart of chunks) { output.set(chunkPart, offset); offset += chunkPart.length; }
      resolve(output.buffer);
    }
  });
  for (const [name, data] of Object.entries(entries)) {
    const entry = mode === "store" ? new ZipPassThrough(name) : new ZipDeflate(name, { level: 6 });
    zip.add(entry);
    entry.push(data, true);
  }
  zip.end();
});

describe("reference SQLite ZIP extraction", () => {
  it.each(["deflate", "store"] as const)("extracts a SQLite file from %s archives", async (mode) => {
    const result = await extractSqliteFromZip(await archive({ "docs/readme.txt": strToU8("skip"), "nested/catalog.db": sqliteHeader() }, mode));
    expect(result.name).toBe("catalog.db");
    expect(result.bytes.subarray(0, 15)).toEqual(sqliteHeader().subarray(0, 15));
  });

  it("rejects missing, ambiguous, corrupt, and path traversal inputs", async () => {
    await expect(extractSqliteFromZip(await archive({ "readme.txt": strToU8("no db") }))).rejects.toThrow("پیدا نشد");
    await expect(extractSqliteFromZip(await archive({ "a.db": sqliteHeader(), "b.sqlite": sqliteHeader() }))).rejects.toThrow("بیش از یک");
    await expect(extractSqliteFromZip(await archive({ "bad.sqlite": strToU8("not sqlite") }))).rejects.toThrow("ساختار SQLite");
    await expect(extractSqliteFromZip(await archive({ "../escape.sqlite": sqliteHeader() }))).rejects.toThrow("مسیر ناامن");
    await expect(extractSqliteFromZip(await archive({ "..\\escape.sqlite": sqliteHeader() }))).rejects.toThrow("مسیر ناامن");
    await expect(extractSqliteFromZip(new Uint8Array([1, 2, 3, 4]).buffer)).rejects.toThrow("ZIP معتبر");
  });
});
