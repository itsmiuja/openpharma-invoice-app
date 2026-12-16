import {
  DEFAULT_LAN_SETTINGS,
  type Company,
  type Invoice,
  type InvoiceImage,
  type LanSettings,
  type Product,
} from "../models";
import { normalizeGtin } from "../gtin";
import { openAppDb, reqResult, runTx, STORES } from "./db";

/* ---------- رابط‌های مخزن (Invoice Engine فقط به این‌ها وابسته است) ---------- */

export class DuplicateCompanyCodeError extends Error {
  constructor(public code: string) {
    super(`شرکتی با کد «${code}» قبلاً ثبت شده است`);
    this.name = "DuplicateCompanyCodeError";
  }
}

export interface CompanyRepository {
  list(): Promise<Company[]>;
  get(id: string): Promise<Company | undefined>;
  add(company: Company): Promise<void>;
  update(company: Company): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface ProductRepository {
  list(): Promise<Product[]>;
  get(gtin: string): Promise<Product | undefined>;
  /** برای واکشی آینده از API: جایگزینی کل فهرست */
  replaceAll(products: Product[]): Promise<void>;
}

export interface InvoiceRepository {
  list(): Promise<Invoice[]>;
  get(id: string): Promise<Invoice | undefined>;
  put(invoice: Invoice): Promise<void>;
  remove(id: string): Promise<void>;
  countByCompany(companyId: string): Promise<number>;
}

export interface SettingsRepository {
  getLan(): Promise<LanSettings>;
  setLan(settings: LanSettings): Promise<void>;
}

export interface InvoiceImageRepository {
  listByInvoice(invoiceId: string): Promise<InvoiceImage[]>;
  get(id: string): Promise<InvoiceImage | undefined>;
  add(image: InvoiceImage): Promise<void>;
  update(image: InvoiceImage): Promise<void>;
  remove(id: string): Promise<void>;
  countByInvoice(invoiceId: string): Promise<number>;
}

export interface Repositories {
  companies: CompanyRepository;
  products: ProductRepository;
  invoices: InvoiceRepository;
  invoiceImages: InvoiceImageRepository;
  settings: SettingsRepository;
}

/* ---------- پیاده‌سازی IndexedDB ---------- */

const isConstraint = (e: unknown) => (e as { name?: string } | null)?.name === "ConstraintError";

export function createIndexedDbRepositories(dbName?: string): Repositories {
  const dbp = openAppDb(dbName);

  const companies: CompanyRepository = {
    async list() {
      const all = await runTx<Company[]>(dbp, STORES.companies, "readonly", (tx) =>
        tx.objectStore(STORES.companies).getAll(),
      );
      return all.sort((a, b) => a.name.localeCompare(b.name, "fa"));
    },
    get: (id) =>
      runTx<Company | undefined>(dbp, STORES.companies, "readonly", (tx) =>
        tx.objectStore(STORES.companies).get(id),
      ),
    async add(company) {
      try {
        await runTx(dbp, STORES.companies, "readwrite", (tx) => tx.objectStore(STORES.companies).add(company));
      } catch (e) {
        if (isConstraint(e)) throw new DuplicateCompanyCodeError(company.code);
        throw e;
      }
    },
    async update(company) {
      try {
        await runTx(dbp, STORES.companies, "readwrite", (tx) => tx.objectStore(STORES.companies).put(company));
      } catch (e) {
        if (isConstraint(e)) throw new DuplicateCompanyCodeError(company.code);
        throw e;
      }
    },
    async remove(id) {
      await runTx(dbp, STORES.companies, "readwrite", (tx) => tx.objectStore(STORES.companies).delete(id));
    },
  };

  const products: ProductRepository = {
    list: () =>
      runTx<Product[]>(dbp, STORES.products, "readonly", (tx) => tx.objectStore(STORES.products).getAll()),
    get: (gtin) =>
      runTx<Product | undefined>(dbp, STORES.products, "readonly", (tx) =>
        tx.objectStore(STORES.products).get(normalizeGtin(gtin)),
      ),
    async replaceAll(list) {
      await runTx(dbp, STORES.products, "readwrite", (tx) => {
        const s = tx.objectStore(STORES.products);
        s.clear();
        for (const p of list) s.put({ gtin: normalizeGtin(p.gtin), name_fa: p.name_fa });
      });
    },
  };

  const invoices: InvoiceRepository = {
    async list() {
      const all = await runTx<Invoice[]>(dbp, STORES.invoices, "readonly", (tx) =>
        tx.objectStore(STORES.invoices).getAll(),
      );
      return all.sort(
        (a, b) =>
          b.invoice_date.localeCompare(a.invoice_date) || b.created_at - a.created_at,
      );
    },
    get: (id) =>
      runTx<Invoice | undefined>(dbp, STORES.invoices, "readonly", (tx) =>
        tx.objectStore(STORES.invoices).get(id),
      ),
    async put(invoice) {
      await runTx(dbp, STORES.invoices, "readwrite", (tx) => tx.objectStore(STORES.invoices).put(invoice));
    },
    async remove(id) {
      // Invoice rows and their image blobs share one transaction so deletion cannot leave orphans.
      await runTx(dbp, [STORES.invoices, STORES.invoiceImages], "readwrite", (tx) => {
        tx.objectStore(STORES.invoices).delete(id);
        const index = tx.objectStore(STORES.invoiceImages).index("invoice_id");
        const cursor = index.openCursor(IDBKeyRange.only(id));
        cursor.onsuccess = () => {
          const entry = cursor.result;
          if (!entry) return;
          entry.delete();
          entry.continue();
        };
      });
    },
    async countByCompany(companyId) {
      const db = await dbp;
      const idx = db.transaction(STORES.invoices, "readonly").objectStore(STORES.invoices).index("company_id");
      return reqResult(idx.count(companyId));
    },
  };

  const invoiceImages: InvoiceImageRepository = {
    async listByInvoice(invoiceId) {
      const rows = await runTx<InvoiceImage[]>(dbp, STORES.invoiceImages, "readonly", (tx) =>
        tx.objectStore(STORES.invoiceImages).index("invoice_id").getAll(IDBKeyRange.only(invoiceId)),
      );
      return rows.sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id));
    },
    get: (id) => runTx<InvoiceImage | undefined>(dbp, STORES.invoiceImages, "readonly", (tx) => tx.objectStore(STORES.invoiceImages).get(id)),
    async add(image) {
      const db = await dbp;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORES.invoices, STORES.invoiceImages], "readwrite");
        const invoiceRequest = tx.objectStore(STORES.invoices).get(image.invoice_id);
        invoiceRequest.onsuccess = () => {
          if (!invoiceRequest.result) {
            tx.abort();
            return;
          }
          tx.objectStore(STORES.invoiceImages).add(image);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("ذخیرهٔ تصویر ناموفق بود"));
        tx.onabort = () => reject(tx.error ?? new Error("فاکتور برای تصویر وجود ندارد یا ذخیره لغو شد"));
      });
    },
    async update(image) {
      const db = await dbp;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORES.invoiceImages, "readwrite");
        const store = tx.objectStore(STORES.invoiceImages);
        const request = store.get(image.id);
        request.onsuccess = () => {
          if (!request.result) {
            tx.abort();
            return;
          }
          store.put(image);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("به‌روزرسانی تصویر ناموفق بود"));
        tx.onabort = () => reject(tx.error ?? new Error("تصویر برای به‌روزرسانی وجود ندارد"));
      });
    },
    async remove(id) {
      await runTx(dbp, STORES.invoiceImages, "readwrite", (tx) => tx.objectStore(STORES.invoiceImages).delete(id));
    },
    countByInvoice(invoiceId) {
      return runTx<number>(dbp, STORES.invoiceImages, "readonly", (tx) => tx.objectStore(STORES.invoiceImages).index("invoice_id").count(IDBKeyRange.only(invoiceId)));
    },
  };

  const settings: SettingsRepository = {
    async getLan() {
      const row = await runTx<{ key: string; value: LanSettings } | undefined>(
        dbp,
        STORES.settings,
        "readonly",
        (tx) => tx.objectStore(STORES.settings).get("lan"),
      );
      return { ...DEFAULT_LAN_SETTINGS, ...(row?.value ?? {}) };
    },
    async setLan(value) {
      await runTx(dbp, STORES.settings, "readwrite", (tx) =>
        tx.objectStore(STORES.settings).put({ key: "lan", value }),
      );
    },
  };

  return { companies, products, invoices, invoiceImages, settings };
}
