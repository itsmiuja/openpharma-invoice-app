import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { extractSqliteFromZip } from "./archive";
import { boundedSelect } from "./query";

import { DEFAULT_REFERENCE_DB_SLOT, inactiveReferenceDbSlot } from "./slots";

const ACTIVE_DB = DEFAULT_REFERENCE_DB_SLOT;
let sqlite3: any;
let db: any;
let openedName: string | null = null;

type Request = { id: number; type: "status" | "import" | "open" | "close" | "query"; filename?: string; bytes?: ArrayBuffer; sql?: string; params?: unknown[] };
const post = (id: number, data: unknown) => self.postMessage({ id, ...data as object });
const friendly = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  if (/quota|no space|disk full/i.test(message)) return "فضای ذخیره‌سازی مرورگر برای این دیتابیس کافی نیست.";
  if (/opfs|cross-origin|sharedarraybuffer|isolation|secure context/i.test(message)) return "ذخیره‌سازی پایدار SQLite در این مرورگر در دسترس نیست. مرورگر به‌روز، HTTPS و هدرهای COOP/COEP لازم است.";
  return message;
};

async function init() {
  if (!sqlite3) sqlite3 = await sqlite3InitModule();
  if (!sqlite3.oo1.OpfsDb) throw new Error("OPFS SQLite در این مرورگر پشتیبانی نمی‌شود.");
}

function execRows(connection: any, sql: string, params: unknown[] = []) {
  return connection.exec({ sql, bind: params, rowMode: "object", returnValue: "resultRows" });
}

async function handle(request: Request) {
  await init();
  if (request.type === "status") {
    const filename = request.filename;
    if (!filename) throw new Error("مسیر دیتابیس فعال برای بررسی وضعیت ارسال نشده است.");
    try {
      const probe = new sqlite3.oo1.OpfsDb(`/${filename}`, "r");
      const result = execRows(probe, "SELECT COUNT(*) AS count FROM sqlite_master");
      probe.close();
      return { status: "installed", filename, size: null, lastModified: null, connected: true, schemaObjects: Number(result[0]?.count ?? 0) };
    } catch (error) {
      if (/no such file|cannot open|unable to open|not found/i.test(String(error))) return { status: "missing" };
      throw error;
    }
  }
  if (request.type === "close") {
    db?.close(); db = undefined; openedName = null;
    return { closed: true };
  }
  if (request.type === "import") {
    if (!request.bytes) throw new Error("فایل ZIP خالی است.");
    const extracted = await extractSqliteFromZip(request.bytes, (progress) => post(request.id, { progress }));
    post(request.id, { progress: 70, sourceName: extracted.name });
    const activeName = request.filename || ACTIVE_DB;
    const stagedName = inactiveReferenceDbSlot(activeName);
    let staged: any;
    try {
      await sqlite3.oo1.OpfsDb.importDb(`/${stagedName}`, extracted.bytes);
      staged = new sqlite3.oo1.OpfsDb(`/${stagedName}`, "r");
      const integrity = execRows(staged, "PRAGMA integrity_check");
      if (integrity.length !== 1 || Object.values(integrity[0])[0] !== "ok") throw new Error("بررسی سلامت دیتابیس ناموفق بود.");
      const tables = execRows(staged, "SELECT name FROM sqlite_master WHERE type IN ('table','view')");
      const names = new Set(tables.map((row: { name: string }) => row.name));
      if (!names.has("products") || !names.has("v_products_full")) throw new Error("ساختار دیتابیس با مرجع محصولات سازگار نیست (products و v_products_full لازم‌اند).");
      const version = String(execRows(staged, "SELECT sqlite_version() AS version")[0]?.version ?? "0.0.0");
      const [major, minor] = version.split(".").map(Number);
      if (major < 3 || (major === 3 && minor < 35)) throw new Error("نسخهٔ SQLite دیتابیس باید 3.35 یا جدیدتر باشد.");
      const productCount = Number(execRows(staged, "SELECT COUNT(*) AS count FROM products")[0]?.count ?? 0);
      // Smoke-test the actual documented product identifier and full-products view on the imported DB.
      execRows(staged, "SELECT irc_no FROM products LIMIT 1");
      execRows(staged, "SELECT * FROM v_products_full LIMIT 1");
      post(request.id, { progress: 95 });
      db?.close();
      db = staged; staged = undefined; openedName = stagedName;
      return { status: "ready", path: stagedName, sourceName: extracted.name, size: extracted.bytes.byteLength, productCount, sqliteVersion: sqlite3.version.libVersion, installedAt: new Date().toISOString() };
    } catch (error) {
      staged?.close();
      throw error;
    }
  }
  const path = request.filename;
  if (!path) throw new Error("مسیر دیتابیس فعال ارسال نشده است.");
  if (!db || openedName !== path) {
    db?.close();
    db = new sqlite3.oo1.OpfsDb(`/${path}`, "r");
    openedName = path;
  }
  if (request.type === "open") {
    const version = execRows(db, "SELECT sqlite_version() AS version");
    return { connected: true, sqliteVersion: version[0]?.version ?? sqlite3.version.libVersion };
  }
  if (request.type === "query") {
    const safeSql = boundedSelect(request.sql ?? "");
    return { rows: execRows(db, safeSql, request.params ?? []).slice(0, 200) };
  }
  throw new Error("درخواست پشتیبانی نمی‌شود.");
}

self.onmessage = async (event: MessageEvent<Request>) => {
  const request = event.data;
  try { post(request.id, { result: await handle(request) }); }
  catch (error) { post(request.id, { error: friendly(error) }); }
};
