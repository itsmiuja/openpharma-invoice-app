import {
  DEFAULT_LAN_SETTINGS,
  type Company,
  type Invoice,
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

export interface Repositories {
  companies: CompanyRepository;
  products: ProductRepository;
  invoices: InvoiceRepository;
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
      await runTx(dbp, STORES.invoices, "readwrite", (tx) => tx.objectStore(STORES.invoices).delete(id));
    },
    async countByCompany(companyId) {
      const db = await dbp;
      const idx = db.transaction(STORES.invoices, "readonly").objectStore(STORES.invoices).index("company_id");
      return reqResult(idx.count(companyId));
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

  return { companies, products, invoices, settings };
}
