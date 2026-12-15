import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { createIndexedDbRepositories, DuplicateCompanyCodeError } from "./storage/repositories";
import { createInvoice } from "./invoice/invoiceOps";
import { InvoiceSession } from "./invoice/invoiceSession";
import { ScanProcessor } from "./scan/scanProcessor";
import { defaultParser } from "./parser";
import { buildInvoicePayload, HttpServerApi } from "./api/serverApi";
import { newId } from "./models";

let dbName = "";
beforeEach(() => {
  dbName = "test-" + Math.random().toString(36).slice(2);
});

const meta = (company_id = "c1") => ({
  invoice_date: "2026-12-14",
  received_date: "2026-12-15",
  company_id,
  invoice_number: "12345",
});

describe("شرکت‌ها", () => {
  it("کد تکراری رد می‌شود و ویرایش با همان کد مجاز است", async () => {
    const { companies } = createIndexedDbRepositories(dbName);
    await companies.add({ id: "a", code: "0010", name: "الف" });
    await expect(companies.add({ id: "b", code: "0010", name: "ب" })).rejects.toBeInstanceOf(DuplicateCompanyCodeError);
    await companies.update({ id: "a", code: "0010", name: "الف ۲" });
    await companies.add({ id: "b", code: "0011", name: "ب" });
    await expect(companies.update({ id: "b", code: "0010", name: "ب" })).rejects.toBeInstanceOf(DuplicateCompanyCodeError);
    const list = await companies.list();
    expect(list.map((c) => c.code).sort()).toEqual(["0010", "0011"]); // صفر ابتدایی حفظ شده
  });
});

describe("ذخیره و بازیابی فاکتور", () => {
  it("پس از بستن و باز کردن مجدد پایگاه داده، فاکتور با ترتیب و صفرهای ابتدایی باقی می‌ماند", async () => {
    const repos = createIndexedDbRepositories(dbName);
    const session = new InvoiceSession(repos.invoices, createInvoice(meta()));
    session.addItem({ gtin: "06260154601124", exp: "280606", lot: "0002600016" });
    session.addItem({ gtin: "06260154601124", exp: "280606", lot: "0002600016" }); // ردیف مشابه جدا می‌ماند
    session.addItem({ gtin: "06260574300867", exp: "", lot: "" });
    await session.flush();

    const reopened = createIndexedDbRepositories(dbName); // اتصال جدید = شبیه‌سازی ورود مجدد
    const saved = await reopened.invoices.get(session.getSnapshot().id);
    expect(saved?.items).toHaveLength(3);
    expect(saved?.items.map((i) => i.position)).toEqual([1, 2, 3]);
    expect(saved?.items[0].lot).toBe("0002600016");
    expect(saved?.items[0].gtin).toBe("06260154601124");
    expect(saved?.items[2]).toMatchObject({ exp: "", lot: "" });
    expect(new Set(saved!.items.map((i) => i.id)).size).toBe(3);
  });

  it("حذف، جابه‌جایی و ویرایش ردیف و ذخیره‌ی ترتیب", async () => {
    const repos = createIndexedDbRepositories(dbName);
    const s = new InvoiceSession(repos.invoices, createInvoice(meta()));
    const a = s.addItem({ gtin: "00000000000001", exp: "", lot: "A" });
    const b = s.addItem({ gtin: "00000000000002", exp: "", lot: "B" });
    const c = s.addItem({ gtin: "00000000000003", exp: "", lot: "C" });
    s.moveItem(c.id, 0);
    s.updateItem(b.id, { lot: "B2", exp: "290101" });
    s.removeItem(a.id);
    s.updateMeta({ invoice_number: "999" });
    await s.flush();
    const saved = await repos.invoices.get(s.getSnapshot().id);
    expect(saved?.items.map((i) => [i.lot, i.position])).toEqual([
      ["C", 1],
      ["B2", 2],
    ]);
    expect(saved?.items[1].exp).toBe("290101");
    expect(saved?.invoice_number).toBe("999");
  });

  it("تغییر نام شرکت ارتباط فاکتور با company_id را از بین نمی‌برد", async () => {
    const repos = createIndexedDbRepositories(dbName);
    await repos.companies.add({ id: "c1", code: "1", name: "قدیم" });
    await repos.invoices.put(createInvoice(meta("c1")));
    await repos.companies.update({ id: "c1", code: "2", name: "جدید" });
    const [inv] = await repos.invoices.list();
    expect((await repos.companies.get(inv.company_id))?.name).toBe("جدید");
    expect(await repos.invoices.countByCompany("c1")).toBe(1);
  });

  it("حذف فاکتور و جلوگیری از بازنویسی آن توسط نشست اسکن باز", async () => {
    const repos = createIndexedDbRepositories(dbName);
    const session = new InvoiceSession(repos.invoices, createInvoice(meta()));
    session.addItem({ gtin: "06260154601124", exp: "", lot: "OLD" });
    await session.flush();
    const id = session.getSnapshot().id;
    session.markDeleted();
    await session.flush();
    await repos.invoices.remove(id);
    session.addItem({ gtin: "06260154601124", exp: "", lot: "LATE" });
    await session.flush();
    expect(await repos.invoices.get(id)).toBeUndefined();
  });

  it("تغییرات پشت‌سرهم و سریع همگی و به‌ترتیب ذخیره می‌شوند", async () => {
    const repos = createIndexedDbRepositories(dbName);
    const s = new InvoiceSession(repos.invoices, createInvoice(meta()));
    for (let i = 0; i < 50; i++) s.addItem({ gtin: "06260154601124", exp: "", lot: String(i) });
    await s.flush();
    const saved = await repos.invoices.get(s.getSnapshot().id);
    expect(saved?.items.map((i) => i.lot)).toEqual(Array.from({ length: 50 }, (_, i) => String(i)));
    expect(s.getSaveState()).toBe("saved");
  });
});

describe("اسکن متوالی", () => {
  const makeRaw = (n: number) => {
    // GTIN ثابت + سریال ۲۰ رقمی یکتا + EXP و LOT
    const serial = String(10000000000000000000n + BigInt(n));
    return `0106260154601124` + `21${serial}` + `17280606` + `10${2600000 + n}`;
  };

  function setup(now: () => number) {
    const repos = createIndexedDbRepositories(dbName);
    const session = new InvoiceSession(repos.invoices, createInvoice(meta()));
    const proc = new ScanProcessor({
      parse: (r) => defaultParser.parse(r),
      addItem: (d) => session.addItem(d),
      now,
    });
    return { repos, session, proc };
  }

  it("۲۵ بارکد متوالی = ۲۵ ردیف مستقل، بدون UID", async () => {
    let t = 0;
    const { repos, session, proc } = setup(() => t);
    for (let i = 0; i < 25; i++) {
      t += 600;
      const out = proc.handle(makeRaw(i));
      expect(out.kind).toBe("added");
    }
    await session.flush();
    const saved = await repos.invoices.get(session.getSnapshot().id);
    expect(saved?.items).toHaveLength(25);
    expect(saved?.items[3]).toMatchObject({ gtin: "06260154601124", exp: "280606", lot: "2600003", position: 4 });
    expect(JSON.stringify(saved)).not.toMatch(/uid|1000000000000000000/i);
    expect(Object.keys(saved!.items[0]).sort()).toEqual(["exp", "gtin", "id", "lot", "position", "quantity"]);
  });

  it("فریم‌های تکراری یک بسته در دید دوربین یک ردیف می‌سازد، پس از دورشدن دوباره ثبت می‌شود", () => {
    let t = 0;
    const { session, proc } = setup(() => t);
    const raw = makeRaw(1);
    expect(proc.handle(raw).kind).toBe("added");
    for (let i = 0; i < 30; i++) {
      t += 100;
      expect(proc.handle(raw).kind).toBe("ignored");
    }
    expect(session.getSnapshot().items).toHaveLength(1);
    t += 5000; // بسته از دید خارج شده و دوباره آمده
    expect(proc.handle(raw).kind).toBe("added");
    expect(session.getSnapshot().items).toHaveLength(2);
  });

  it("بارکد نامعتبر ردیف نمی‌سازد و اسکن بعدی عادی کار می‌کند", () => {
    let t = 0;
    const { session, proc } = setup(() => t);
    t += 1000;
    const bad = proc.handle("0106260154601125"); // رقم کنترل غلط
    expect(bad.kind).toBe("rejected");
    t += 1000;
    expect(proc.handle("random text").kind).toBe("rejected");
    expect(session.getSnapshot().items).toHaveLength(0);
    t += 1000;
    expect(proc.handle(makeRaw(7)).kind).toBe("added");
    expect(session.getSnapshot().items).toHaveLength(1);
  });
});

describe("ارسال به LAN", () => {
  const company = { id: "c1", code: "0100", name: "پخش" };

  it("Payload کامل است و UID ندارد", () => {
    const s = new InvoiceSession(createIndexedDbRepositories(dbName).invoices, createInvoice(meta()));
    s.addItem({ gtin: "06260154601124", exp: "280606", lot: "2600016" });
    s.addItem({ gtin: "06260574300867", exp: "", lot: "" });
    s.setItemQuantity(s.getSnapshot().items[0].id, 7);
    const p = buildInvoicePayload(s.getSnapshot(), company, new Date("2026-01-01T00:00:00Z"));
    expect(p).toMatchObject({
      invoice_number: "12345",
      invoice_date: "2026-12-14",
      received_date: "2026-12-15",
      company: { code: "0100", name: "پخش" },
    });
    expect(p.items).toEqual([
      { position: 1, gtin: "06260154601124", exp: "280606", lot: "2600016", quantity: 7 },
      { position: 2, gtin: "06260574300867", exp: null, lot: null, quantity: 0 },
    ]);
    expect(JSON.stringify(p).toLowerCase()).not.toContain("uid");
  });

  it("ارسال چندباره مجاز است و هر بار وضعیت فعلی را می‌فرستد", async () => {
    const bodies: string[] = [];
    const orig = globalThis.fetch;
    globalThis.fetch = (async (_u: string, init: RequestInit) => {
      bodies.push(String(init.body));
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    try {
      const api = new HttpServerApi({ protocol: "http", host: "192.168.1.100", port: "8080" }, 1000, "http:");
      const s = new InvoiceSession(createIndexedDbRepositories(dbName).invoices, createInvoice(meta()));
      s.addItem({ gtin: "06260154601124", exp: "", lot: "" });
      await api.sendInvoice(buildInvoicePayload(s.getSnapshot(), company));
      s.addItem({ gtin: "06260574300867", exp: "", lot: "" });
      await api.sendInvoice(buildInvoicePayload(s.getSnapshot(), company));
      expect(bodies.map((b) => JSON.parse(b).items.length)).toEqual([1, 2]);
    } finally {
      globalThis.fetch = orig;
    }
  });

  it("Mixed Content و تنظیمات ناقص با خطای مشخص گزارش می‌شوند", async () => {
    const payload = { id: newId("x") } as never;
    await expect(
      new HttpServerApi({ protocol: "http", host: "192.168.1.100", port: "8080" }, 1000, "https:").sendInvoice(payload),
    ).rejects.toMatchObject({ kind: "MIXED_CONTENT" });
    await expect(
      new HttpServerApi({ protocol: "http", host: "", port: "" }, 1000, "http:").sendInvoice(payload),
    ).rejects.toMatchObject({ kind: "NOT_CONFIGURED" });
  });
});
