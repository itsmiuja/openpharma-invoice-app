// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReferenceDbClient } from "./referenceDb";
import { DEFAULT_REFERENCE_DB_SLOT, REFERENCE_DB_SLOT_A, REFERENCE_DB_SLOT_B } from "./slots";

type RequestMessage = { id: number; type: string; filename?: string; bytes?: ArrayBuffer; sql?: string; params?: unknown[] };
const workerInstances: FakeWorker[] = [];
let storedFiles = new Set<string>();
let failNextImport = false;

class FakeWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  requests: RequestMessage[] = [];
  constructor() { workerInstances.push(this); }
  postMessage(message: RequestMessage) {
    this.requests.push(message);
    queueMicrotask(() => {
      let result: unknown;
      let error: string | undefined;
      const filename = message.filename;
      if (message.type === "import") {
        if (failNextImport) { failNextImport = false; error = "test invalid sqlite"; }
        else {
          const path = filename === REFERENCE_DB_SLOT_A ? REFERENCE_DB_SLOT_B : REFERENCE_DB_SLOT_A;
          storedFiles.add(path);
          result = { status: "ready", path, sourceName: "irc_slim.sqlite", size: 1000, productCount: 3, sqliteVersion: "3.55.0", installedAt: "2026-12-17T00:00:00.000Z" };
        }
      } else if (message.type === "status") {
        result = { status: filename && storedFiles.has(filename) ? "installed" : "missing", filename };
      } else if (message.type === "open") {
        result = { connected: true, sqliteVersion: "3.55.0", filename };
      } else if (message.type === "query") {
        result = { rows: [{ irc_no: "0000000000000001", filename }] };
      } else if (message.type === "close") result = { closed: true };
      this.onmessage?.({ data: error ? { id: message.id, error } : { id: message.id, result } } as MessageEvent);
    });
  }
  terminate() {}
}

const originalWorker = globalThis.Worker;
const originalStorage = Object.getOwnPropertyDescriptor(navigator, "storage");

afterEach(() => {
  localStorage.clear();
  vi.stubGlobal("Worker", originalWorker);
  if (originalStorage) Object.defineProperty(navigator, "storage", originalStorage);
  else Reflect.deleteProperty(navigator, "storage");
  workerInstances.length = 0;
  storedFiles = new Set();
  failNextImport = false;
  vi.restoreAllMocks();
});

describe("active OPFS slot client lifecycle", () => {
  it("installs to B, queries it, and reconnects to B after client recreation (refresh)", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    Object.defineProperty(navigator, "storage", { configurable: true, value: { getDirectory: vi.fn() } });
    const file = new File(["zip"], "reference.zip", { type: "application/zip" });
    const client = new ReferenceDbClient();
    const installed = await client.install(file);
    expect(installed.path).toBe(REFERENCE_DB_SLOT_B);
    expect(localStorage.getItem("openpharma.referenceDb.active")).toBe(REFERENCE_DB_SLOT_B);
    expect(workerInstances[0].requests.find((r) => r.type === "import")?.filename).toBe(DEFAULT_REFERENCE_DB_SLOT);
    await client.openDatabase();

    const rows = await client.executeQuery("SELECT irc_no FROM products WHERE irc_no = ?", ["0000000000000001"]);
    expect(rows[0]).toMatchObject({ irc_no: "0000000000000001", filename: REFERENCE_DB_SLOT_B });
    expect(workerInstances[0].requests.filter((r) => ["status", "open", "query"].includes(r.type)).map((r) => [r.type, r.filename])).toEqual([
      ["status", REFERENCE_DB_SLOT_B], ["open", REFERENCE_DB_SLOT_B], ["status", REFERENCE_DB_SLOT_B], ["open", REFERENCE_DB_SLOT_B], ["query", REFERENCE_DB_SLOT_B],
    ]);

    const refreshedClient = new ReferenceDbClient();
    await refreshedClient.openDatabase();
    expect(workerInstances[1].requests.map((r) => [r.type, r.filename])).toEqual([["status", REFERENCE_DB_SLOT_B], ["open", REFERENCE_DB_SLOT_B]]);
  });

  it("replaces B with A on success and leaves A active if a later install fails", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    Object.defineProperty(navigator, "storage", { configurable: true, value: { getDirectory: vi.fn() } });
    const client = new ReferenceDbClient();
    await client.install(new File(["first"], "first.zip"));
    expect(localStorage.getItem("openpharma.referenceDb.active")).toBe(REFERENCE_DB_SLOT_B);

    const replacement = await client.install(new File(["second"], "second.zip"));
    expect(replacement.path).toBe(REFERENCE_DB_SLOT_A);
    expect(localStorage.getItem("openpharma.referenceDb.active")).toBe(REFERENCE_DB_SLOT_A);
    expect(await client.executeQuery("SELECT irc_no FROM products LIMIT 1")).toEqual([{ irc_no: "0000000000000001", filename: REFERENCE_DB_SLOT_A }]);

    failNextImport = true;
    await expect(client.install(new File(["invalid"], "invalid.zip"))).rejects.toThrow("test invalid sqlite");
    expect(localStorage.getItem("openpharma.referenceDb.active")).toBe(REFERENCE_DB_SLOT_A);
    expect(await client.executeQuery("SELECT irc_no FROM products LIMIT 1")).toEqual([{ irc_no: "0000000000000001", filename: REFERENCE_DB_SLOT_A }]);
  });
});
