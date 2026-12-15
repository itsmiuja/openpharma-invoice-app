/** پوشش نازک و بدون وابستگی روی IndexedDB */

export const DB_NAME = "pharmacy-invoice-db";
export const DB_VERSION = 2;

export const STORES = {
  companies: "companies",
  products: "products",
  invoices: "invoices",
  invoiceImages: "invoiceImages",
  settings: "settings",
} as const;

export function openAppDb(name: string = DB_NAME): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB در این مرورگر در دسترس نیست"));
      return;
    }
    const req = indexedDB.open(name, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.companies)) {
        const s = db.createObjectStore(STORES.companies, { keyPath: "id" });
        s.createIndex("code", "code", { unique: true });
      }
      if (!db.objectStoreNames.contains(STORES.products)) {
        db.createObjectStore(STORES.products, { keyPath: "gtin" });
      }
      if (!db.objectStoreNames.contains(STORES.invoices)) {
        const s = db.createObjectStore(STORES.invoices, { keyPath: "id" });
        s.createIndex("company_id", "company_id", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.settings)) {
        db.createObjectStore(STORES.settings, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(STORES.invoiceImages)) {
        const images = db.createObjectStore(STORES.invoiceImages, { keyPath: "id" });
        images.createIndex("invoice_id", "invoice_id", { unique: false });
        images.createIndex("invoice_id_created_at", ["invoice_id", "created_at"], { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("باز کردن پایگاه داده ناموفق بود"));
    req.onblocked = () => reject(new Error("پایگاه داده توسط تب دیگری قفل شده است"));
  });
}

/** اجرای یک تراکنش و انتظار تا commit کامل */
export async function runTx<T>(
  dbp: Promise<IDBDatabase>,
  stores: string | string[],
  mode: IDBTransactionMode,
  fn: (tx: IDBTransaction) => IDBRequest<T> | Promise<T> | void,
): Promise<T> {
  const db = await dbp;
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result: T;
    const out = fn(tx);
    if (out instanceof IDBRequest) {
      out.onsuccess = () => {
        result = out.result as T;
      };
    } else if (out && typeof (out as Promise<T>).then === "function") {
      (out as Promise<T>).then((v) => (result = v), reject);
    }
    tx.oncomplete = () => resolve(result);
    tx.onerror = (ev) => reject((ev.target as IDBRequest | null)?.error ?? tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("تراکنش لغو شد"));
  });
}

export function reqResult<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
