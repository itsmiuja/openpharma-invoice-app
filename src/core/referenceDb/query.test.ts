import { describe, expect, it } from "vitest";
import { boundedSelect } from "./query";

describe("read-only SQLite query API", () => {
  it("limits valid SELECT results and strips one trailing semicolon", () => {
    expect(boundedSelect("SELECT irc_no FROM products; ")).toBe("SELECT * FROM (SELECT irc_no FROM products) LIMIT 200");
  });

  it("allows SQLite replace() inside a read-only SELECT", () => {
    expect(boundedSelect("SELECT replace(name, 'آ', 'ا') FROM products WHERE name LIKE ?")).toBe(
      "SELECT * FROM (SELECT replace(name, 'آ', 'ا') FROM products WHERE name LIKE ?) LIMIT 200",
    );
  });

  it.each([
    "UPDATE products SET irc_no = 'x'",
    "REPLACE INTO products (irc_no) VALUES ('x')",
    "SELECT 1; DROP TABLE products",
    "SELECT 1; REPLACE INTO products (irc_no) VALUES ('x')",
    "PRAGMA integrity_check",
    "WITH items AS (SELECT 1) SELECT * FROM items",
  ])("rejects SQL outside the single SELECT-only API: %s", (sql) => {
    expect(() => boundedSelect(sql)).toThrow("فقط یک دستور SELECT");
  });
});
