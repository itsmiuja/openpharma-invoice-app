import { DEFAULT_REFERENCE_DB_SLOT } from "./slots";

export type ReferenceDatabaseStatus = {
  status: "missing" | "installed" | "error";
  filename?: string;
  size?: number;
  lastModified?: number;
  connected?: boolean;
  sqliteVersion?: string;
  productCount?: number;
  sourceName?: string;
  installedAt?: string;
  error?: string;
};
export type QueryValue = string | number | null | Uint8Array;
export type QueryRow = Record<string, QueryValue>;

type WorkerResponse = { id: number; result?: unknown; error?: string; progress?: number; sourceName?: string };
const ACTIVE_META = "openpharma.referenceDb.active";
const META_KEY = "openpharma.referenceDb.meta";

export class ReferenceDbClient {
  private worker: Worker | null = null;
  private sequence = 0;
  private pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void; progress?: (value: number) => void }>();

  private getWorker() {
    if (this.worker) return this.worker;
    if (typeof Worker === "undefined") throw new Error("مرورگر از Web Worker پشتیبانی نمی‌کند.");
    const worker = new Worker(new URL("./referenceDb.worker.ts", import.meta.url), { type: "module", name: "reference-sqlite" });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const message = event.data;
      const task = this.pending.get(message.id);
      if (!task) return;
      if (typeof message.progress === "number") task.progress?.(message.progress);
      if (message.error) { this.pending.delete(message.id); task.reject(new Error(message.error)); }
      else if ("result" in message) { this.pending.delete(message.id); task.resolve(message.result); }
    };
    worker.onerror = () => {
      for (const task of this.pending.values()) task.reject(new Error("راه‌اندازی موتور SQLite ناموفق بود."));
      this.pending.clear();
      worker.terminate();
      this.worker = null;
    };
    this.worker = worker;
    return worker;
  }

  private call<T>(type: string, extra: Record<string, unknown> = {}, progress?: (value: number) => void, transfer: Transferable[] = []): Promise<T> {
    const worker = this.getWorker();
    const id = ++this.sequence;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, progress });
      worker.postMessage({ id, type, ...extra }, transfer);
    });
  }

  private activeFilename() {
    return localStorage.getItem(ACTIVE_META) || DEFAULT_REFERENCE_DB_SLOT;
  }

  async status(): Promise<ReferenceDatabaseStatus> {
    if (!navigator.storage?.getDirectory) return { status: "error", error: "این مرورگر از OPFS پشتیبانی نمی‌کند." };
    const filename = this.activeFilename();
    try {
      const disk = await this.call<Omit<ReferenceDatabaseStatus, "connected">>("status", { filename });
      if (disk.status !== "installed") return { status: "missing" };
      const meta = this.readMeta();
      let connected = false;
      let sqliteVersion: string | undefined;
      try {
        const result = await this.call<{ connected: boolean; sqliteVersion: string }>("open", { filename });
        connected = result.connected; sqliteVersion = result.sqliteVersion;
      } catch { /* report file status even if connection cannot yet be opened */ }
      return { ...disk, ...meta, size: meta.size, connected, sqliteVersion };
    } catch (error) {
      return { status: "error", error: error instanceof Error ? error.message : "خواندن پایگاه داده ناموفق بود." };
    }
  }

  async install(file: File, onProgress?: (value: number) => void) {
    if (!file.name.toLowerCase().endsWith(".zip")) throw new Error("لطفاً یک فایل ZIP انتخاب کنید.");
    if (file.size > 120 * 1024 * 1024) throw new Error("حجم ZIP نباید بیش از 120 مگابایت باشد.");
    const previousPath = this.activeFilename();
    const bytes = await file.arrayBuffer();
    const result = await this.call<{ status: string; path: string; sourceName: string; size: number; productCount: number; sqliteVersion: string; installedAt: string }>("import", { bytes, filename: previousPath }, onProgress, [bytes]);
    // Commit pointer only after the worker fully extracted and verified the staged DB.
    localStorage.setItem(ACTIVE_META, result.path);
    localStorage.setItem(META_KEY, JSON.stringify({ filename: file.name, sourceName: result.sourceName, size: result.size, productCount: result.productCount, sqliteVersion: result.sqliteVersion, installedAt: result.installedAt }));
    await this.call("close");
    return result;
  }

  private async connectFile(filename: string) {
    if (!navigator.storage?.getDirectory) throw new Error("این مرورگر از OPFS پشتیبانی نمی‌کند.");
    const status = await this.call<{ status: string }>("status", { filename });
    if (status.status !== "installed") throw new Error("پایگاه داده مرجع هنوز نصب نشده است.");
    return this.call<{ connected: boolean; sqliteVersion: string }>("open", { filename });
  }

  openDatabase() { return this.connectFile(this.activeFilename()); }

  closeDatabase() { return this.call<{ closed: boolean }>("close"); }

  async executeQuery(sql: string, params: QueryValue[] = []): Promise<QueryRow[]> {
    const filename = this.activeFilename();
    await this.connectFile(filename);
    const result = await this.call<{ rows: QueryRow[] }>("query", { filename, sql, params });
    return result.rows;
  }

  private readMeta() {
    try { return JSON.parse(localStorage.getItem(META_KEY) || "{}"); } catch { return {}; }
  }
}

export const referenceDatabase = new ReferenceDbClient();
export const getDatabaseStatus = () => referenceDatabase.status();
export const openDatabase = () => referenceDatabase.openDatabase();
export const closeDatabase = () => referenceDatabase.closeDatabase();
export const executeQuery = (sql: string, params?: QueryValue[]) => referenceDatabase.executeQuery(sql, params);
