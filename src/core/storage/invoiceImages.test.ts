import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { createIndexedDbRepositories } from "./repositories";
import { createInvoice } from "../invoice/invoiceOps";
import { DB_VERSION, openAppDb, STORES } from "./db";

const invoice = (id: string) => ({ ...createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: "co", invoice_number: id }), id });
const image = (id: string, invoiceId: string) => ({ id, invoice_id: invoiceId, blob: new Blob([id], { type: "image/png" }), created_at: 5, mime_type: "image/png", size: id.length, file_name: `${id}.png` });

describe("تصاویر مستقل فاکتور", () => {
  it("Blob را پایدار ذخیره و بر اساس فاکتور جدا و مرتب بازیابی می‌کند", async () => {
    const repos = createIndexedDbRepositories(`gallery-${Math.random()}`);
    await repos.invoices.put(invoice("a"));
    await repos.invoices.put(invoice("b"));
    await repos.invoiceImages.add(image("z", "a"));
    await repos.invoiceImages.add(image("x", "b"));
    await repos.invoiceImages.add(image("a", "a"));
    const results = await repos.invoiceImages.listByInvoice("a");
    expect(results.map((item) => item.id)).toEqual(["a", "z"]);
    expect(results[0].blob).toBeInstanceOf(Blob);
    expect(await repos.invoiceImages.countByInvoice("b")).toBe(1);
  });

  it("به‌روزرسانی، همان رکورد و متادیتا را جایگزین می‌کند و در خطا نسخهٔ قبلی را نگه می‌دارد", async () => {
    const repos = createIndexedDbRepositories(`gallery-update-${Math.random()}`);
    await repos.invoices.put(invoice("a"));
    const original = image("stable-id", "a");
    await repos.invoiceImages.add(original);
    const rotated = { ...original, blob: new Blob(["rotated"], { type: "image/png" }), mime_type: "image/png", size: 7 };
    await repos.invoiceImages.update(rotated);
    expect(await repos.invoiceImages.get("stable-id")).toEqual(rotated);
    await expect(repos.invoiceImages.update({ ...rotated, blob: (() => {}) as unknown as Blob })).rejects.toBeTruthy();
    expect(await repos.invoiceImages.get("stable-id")).toEqual(rotated);
    await expect(repos.invoiceImages.update({ ...rotated, id: "missing" })).rejects.toBeTruthy();
    expect(await repos.invoiceImages.countByInvoice("a")).toBe(1);
  });

  it("حذف یک فاکتور، فقط تصاویر همان فاکتور را پاک می‌کند", async () => {
    const repos = createIndexedDbRepositories(`gallery-${Math.random()}`);
    await repos.invoices.put(invoice("a"));
    await repos.invoices.put(invoice("b"));
    await repos.invoiceImages.add(image("ia", "a"));
    await repos.invoiceImages.add(image("ib", "b"));
    await repos.invoices.remove("a");
    expect(await repos.invoiceImages.countByInvoice("a")).toBe(0);
    expect(await repos.invoiceImages.countByInvoice("b")).toBe(1);
  });

  it("upgrade از نسخهٔ یک storeهای موجود را حفظ و store تصویر را اضافه می‌کند", async () => {
    const name = `migration-${Math.random()}`;
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORES.invoices, { keyPath: "id" });
        request.result.createObjectStore(STORES.companies, { keyPath: "id" });
      };
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction([STORES.invoices, STORES.companies], "readwrite");
        tx.objectStore(STORES.invoices).put({ id: "preserved", data: "unchanged" });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
    const db = await openAppDb(name);
    expect(DB_VERSION).toBe(2);
    expect(db.objectStoreNames.contains(STORES.invoiceImages)).toBe(true);
    const tx = db.transaction(STORES.invoices, "readonly");
    const row = await new Promise((resolve, reject) => {
      const request = tx.objectStore(STORES.invoices).get("preserved");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    expect(row).toEqual({ id: "preserved", data: "unchanged" });
    db.close();
  });
});
