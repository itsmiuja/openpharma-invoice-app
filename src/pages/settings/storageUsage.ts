import { DB_NAME, STORES } from "../../core/storage/db";

export type PartialEstimate = { bytes: number | null; status: "ok" | "unavailable" | "partial"; note?: string };
export type StorageSnapshot = {
  usage: number | null;
  quota: number | null;
  updatedAt: Date;
  indexedDb: PartialEstimate;
  invoiceImages: PartialEstimate;
  cache: PartialEstimate;
  localStorage: PartialEstimate;
  persistent: boolean | null;
  persistentSupported: boolean;
};

const IDB_RECORD_LIMIT = 20_000;
const CACHE_BYTE_LIMIT = 25 * 1024 * 1024;

/** Rough structured-clone size estimate; Blob and binary view payload sizes are counted directly. */
export function approximateValueBytes(value: unknown, seen = new WeakSet<object>()): number {
  if (typeof value === "string") return new TextEncoder().encode(value).byteLength;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") return 8;
  if (value == null || typeof value === "function" || typeof value === "symbol") return 0;
  if (typeof value !== "object") return 0;
  if (seen.has(value)) return 0;
  seen.add(value);
  if (typeof Blob !== "undefined" && value instanceof Blob) return value.size;
  if (value instanceof ArrayBuffer) return value.byteLength;
  if (ArrayBuffer.isView(value)) return value.byteLength;
  if (value instanceof Date) return 8;
  if (Array.isArray(value)) return value.reduce((sum, entry) => sum + approximateValueBytes(entry, seen), 0);
  if (value instanceof Map) {
    let size = 0;
    value.forEach((entry, key) => { size += approximateValueBytes(key, seen) + approximateValueBytes(entry, seen); });
    return size;
  }
  if (value instanceof Set) {
    let size = 0;
    value.forEach((entry) => { size += approximateValueBytes(entry, seen); });
    return size;
  }
  let size = 0;
  for (const [key, entry] of Object.entries(value)) size += approximateValueBytes(key, seen) + approximateValueBytes(entry, seen);
  return size;
}

export function estimateLocalStorage(storage?: Storage): PartialEstimate {
  try {
    const source = storage ?? globalThis.localStorage;
    if (!source) return { bytes: null, status: "unavailable", note: "LocalStorage در دسترس نیست" };
    let bytes = 0;
    for (let index = 0; index < source.length; index++) {
      const key = source.key(index);
      if (key == null) continue;
      const value = source.getItem(key) ?? "";
      // مرورگرها غالباً رشته‌ها را UTF-16 نگه می‌دارند؛ این یک برآورد است نه اندازهٔ دقیق quota.
      bytes += (key.length + value.length) * 2;
    }
    return { bytes, status: "ok", note: "برآورد بر پایهٔ طول رشته‌های UTF-16" };
  } catch {
    return { bytes: null, status: "unavailable", note: "خواندن LocalStorage مجاز نیست" };
  }
}

function openExistingAppDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    const request = indexedDB.open(DB_NAME);
    request.onupgradeneeded = () => request.transaction?.abort(); // اگر وجود نداشت، دیتابیس/فروشگاه جدید نساز.
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => {
      if (request.error?.name === "AbortError") resolve(null);
      else reject(request.error ?? new Error("IndexedDB unavailable"));
    };
  });
}

export type DatabaseEstimate = PartialEstimate & { invoiceImagesBytes: number | null };

export async function estimateIndexedDb(): Promise<DatabaseEstimate> {
  let db: IDBDatabase | null = null;
  try {
    db = await openExistingAppDb();
    if (!db) return { bytes: null, invoiceImagesBytes: null, status: "unavailable", note: "پایگاه دادهٔ برنامه موجود نیست یا IndexedDB پشتیبانی نمی‌شود" };
    const stores = [STORES.companies, STORES.products, STORES.invoices, STORES.invoiceImages, STORES.settings].filter((name) => db!.objectStoreNames.contains(name));
    if (!stores.length) return { bytes: null, invoiceImagesBytes: null, status: "unavailable", note: "فروشگاه‌های دادهٔ برنامه پیدا نشدند" };
    return await new Promise<PartialEstimate>((resolve, reject) => {
      const tx = db!.transaction(stores, "readonly");
      let bytes = 0;
      let invoiceImagesBytes = 0;
      let records = 0;
      let limited = false;
      let storeIndex = 0;
      const scanNextStore = () => {
        if (storeIndex >= stores.length || records >= IDB_RECORD_LIMIT) { limited = records >= IDB_RECORD_LIMIT; return; }
        const request = tx.objectStore(stores[storeIndex++]).openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) { scanNextStore(); return; }
          records++;
          bytes += approximateValueBytes(cursor.value);
          if (stores[storeIndex - 1] === STORES.invoiceImages) {
            const image = cursor.value as { blob?: Blob };
            if (typeof Blob !== "undefined" && image.blob instanceof Blob) invoiceImagesBytes += image.blob.size;
          }
          if (records >= IDB_RECORD_LIMIT) { limited = true; return; }
          cursor.continue();
        };
        request.onerror = () => reject(request.error ?? new Error("IndexedDB cursor failed"));
      };
      tx.oncomplete = () => resolve({ bytes, invoiceImagesBytes, status: limited ? "partial" : "ok", note: limited ? `حداقل برآورد؛ بررسی پس از ${records.toLocaleString("en-US")} رکورد متوقف شد` : "تخمین تقریبی از داده‌های قابل‌دسترسی" });
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
      scanNextStore();
    });
  } catch {
    return { bytes: null, status: "unavailable", note: "اندازه‌گیری داده‌های IndexedDB ناموفق بود" };
  } finally {
    db?.close();
  }
}

export async function estimateCacheStorage(cacheStorage?: CacheStorage): Promise<PartialEstimate> {
  try {
    const source = cacheStorage ?? globalThis.caches;
    if (!source) return { bytes: null, status: "unavailable", note: "Cache Storage در دسترس نیست" };
    let bytes = 0;
    let partial = false;
    const names = await source.keys();
    outer: for (const name of names) {
      const cache = await source.open(name);
      const requests = await cache.keys();
      for (const request of requests) {
        const response = await cache.match(request);
        if (!response) continue;
        if (response.type === "opaque" || !response.body) { partial = true; continue; }
        const reader = response.clone().body!.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes >= CACHE_BYTE_LIMIT) {
            partial = true;
            await reader.cancel();
            break outer;
          }
        }
      }
    }
    return { bytes, status: partial ? "partial" : "ok", note: partial ? "تخمین حداقلی؛ بخشی از پاسخ‌ها غیرقابل خواندن بود یا حد بررسی رسید" : "جمع تقریبی اندازهٔ بدنهٔ Responseها" };
  } catch {
    return { bytes: null, status: "unavailable", note: "خواندن Cache Storage ممکن نشد" };
  }
}

export async function loadStorageSnapshot(storage?: StorageManager): Promise<StorageSnapshot> {
  const updatedAt = new Date();
  let manager = storage;
  try { manager ??= globalThis.navigator?.storage; } catch { /* Storage API getter can be blocked */ }
  const [overall, indexedDb, cache, persistent] = await Promise.allSettled([
    Promise.resolve().then(() => manager?.estimate ? manager.estimate() : Promise.reject(new Error("Storage estimate unsupported"))),
    estimateIndexedDb(),
    estimateCacheStorage(),
    Promise.resolve().then(() => manager?.persisted ? manager.persisted() : Promise.reject(new Error("Persistent storage unsupported"))),
  ]);
  const localStorage = estimateLocalStorage();
  const estimate = overall.status === "fulfilled" ? overall.value : undefined;
  const persistentSupported = !!manager?.persisted;
  return {
    usage: typeof estimate?.usage === "number" ? estimate.usage : null,
    quota: typeof estimate?.quota === "number" ? estimate.quota : null,
    updatedAt,
    indexedDb: indexedDb.status === "fulfilled" ? indexedDb.value : { bytes: null, invoiceImagesBytes: null, status: "unavailable", note: "اندازه‌گیری IndexedDB ناموفق بود" },
    invoiceImages: indexedDb.status === "fulfilled" && indexedDb.value.invoiceImagesBytes != null
      ? { bytes: indexedDb.value.invoiceImagesBytes, status: indexedDb.value.status, note: "اندازهٔ واقعی Blobهای پیوست‌شده؛ زیرمجموعهٔ IndexedDB" }
      : { bytes: null, status: "unavailable", note: "اندازهٔ تصاویر پیوست‌شده قابل تفکیک نیست" },
    cache: cache.status === "fulfilled" ? cache.value : { bytes: null, status: "unavailable", note: "اندازه‌گیری Cache Storage ناموفق بود" },
    localStorage,
    persistent: persistent.status === "fulfilled" ? persistent.value : null,
    persistentSupported,
  };
}

export async function requestPersistentStorage(storage?: StorageManager): Promise<boolean> {
  let manager = storage;
  try { manager ??= globalThis.navigator?.storage; } catch { /* unavailable in restricted contexts */ }
  if (!manager?.persist) throw new Error("درخواست Persistent Storage در این مرورگر پشتیبانی نمی‌شود");
  return manager.persist();
}
