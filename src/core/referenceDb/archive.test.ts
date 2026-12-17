import { describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { extractSqliteFromZip } from "./archive";

const sqliteHeader = () => {
  const bytes = new Uint8Array(128);
  bytes.set(strToU8("SQLite format 3"), 0);
  bytes[15] = 0;
  bytes[16] = 1;
  return bytes;
};
const archive = (entries: Record<string, Uint8Array>) => zipSync(Object.fromEntries(Object.entries(entries).map(([name, data]) => [name, data]))).buffer;

describe("reference SQLite ZIP extraction", () => {
  it("finds a SQLite file regardless of its archive name and ignores unrelated files", async () => {
    const result = await extractSqliteFromZip(archive({ "docs/readme.txt": strToU8("skip"), "nested/catalog.db": sqliteHeader() }));
    expect(result.name).toBe("catalog.db");
    expect(result.bytes.subarray(0, 15)).toEqual(sqliteHeader().subarray(0, 15));
  });

  it("rejects missing, ambiguous, corrupt, and path traversal inputs", async () => {
    await expect(extractSqliteFromZip(archive({ "readme.txt": strToU8("no db") }))).rejects.toThrow("پیدا نشد");
    await expect(extractSqliteFromZip(archive({ "a.db": sqliteHeader(), "b.sqlite": sqliteHeader() }))).rejects.toThrow("بیش از یک");
    await expect(extractSqliteFromZip(archive({ "bad.sqlite": strToU8("not sqlite") }))).rejects.toThrow("ساختار SQLite");
    await expect(extractSqliteFromZip(archive({ "../escape.sqlite": sqliteHeader() }))).rejects.toThrow("مسیر ناامن");
    await expect(extractSqliteFromZip(new Uint8Array([1, 2, 3, 4]).buffer)).rejects.toThrow("ZIP معتبر");
  });
});
