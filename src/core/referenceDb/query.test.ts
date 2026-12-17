import { describe, expect, it } from "vitest";
import { boundedSelect } from "./query";

describe("read-only SQLite query API", () => {
  it("limits valid SELECT results and strips one trailing semicolon", () => {
    expect(boundedSelect("SELECT irc_no FROM products; ")).toBe("SELECT * FROM (SELECT irc_no FROM products) LIMIT 200");
  });

  it.each([
    "UPDATE products SET irc_no = 'x'",
    "SELECT 1; DROP TABLE products",
    "PRAGMA integrity_check",
    "WITH items AS (SELECT 1) SELECT * FROM items",
  ])("rejects SQL outside the single SELECT-only API: %s", (sql) => {
    expect(() => boundedSelect(sql)).toThrow("فقط یک دستور SELECT");
  });
});
