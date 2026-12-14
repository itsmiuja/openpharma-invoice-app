// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const cam = vi.hoisted(() => ({ onRaw: undefined as undefined | ((raw: string) => void), started: 0 }));
vi.mock("../core/reader/cameraScanner", () => ({
  CameraScanner: class {
    engineName = "fake";
    torchSupported = false;
    constructor(_video: unknown, cb: { onRaw: (raw: string) => void }) {
      cam.onRaw = cb.onRaw;
    }
    async start() {
      cam.started++;
    }
    stop() {}
    async setTorch() {}
  },
}));

import { InvoicePage } from "../pages/InvoicePage";
import { getRepos } from "../core/services";
import { createInvoice } from "../core/invoice/invoiceOps";

const serial = (n: number) => String(10000000000000000000n + BigInt(n));
const raw = (n: number, gtin = "06260154601124") => `01${gtin}21${serial(n)}17280606102600${String(n).padStart(3, "0")}`;

beforeAll(() => {
  Element.prototype.scrollTo = () => {};
});
afterEach(cleanup);

async function openInvoice() {
  const repos = getRepos();
  cam.onRaw = undefined;
  await repos.companies.update({ id: "c1", code: "0100", name: "پخش البرز" });
  await repos.products.replaceAll([{ gtin: "06260154601124", name_fa: "استامینوفن ۵۰۰ میلی‌گرم" }]);
  const inv = createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: "c1", invoice_number: "A-77" });
  await repos.invoices.put(inv);
  render(<InvoicePage id={inv.id} autoScan />);
  await waitFor(() => expect(cam.onRaw).toBeTypeOf("function"));
  expect(screen.queryByRole("button", { name: "اطلاعات" })).toBeNull();
  return { repos, id: inv.id };
}

const scan = (value: string) => act(async () => cam.onRaw!(value));
const rows = () => document.querySelectorAll("[data-row-id]");

describe("صفحه‌ی فاکتور: اسکن متوالی هم‌زمان با ورود دستی", () => {
  it("اسکن‌ها هنگام تایپ در فرم دستی ردیف اضافه می‌کنند و متن/فوکوس حفظ می‌شود", async () => {
    const { repos, id } = await openInvoice();
    expect(cam.started).toBe(1);

    fireEvent.click(await screen.findByText("ردیف دستی"));
    const gtinInput = screen.getByPlaceholderText("GTIN") as HTMLInputElement;
    const lotInput = screen.getByPlaceholderText("LOT") as HTMLInputElement;
    gtinInput.focus();
    fireEvent.change(gtinInput, { target: { value: "0626015460" } });
    fireEvent.change(lotInput, { target: { value: "L-12" } });
    gtinInput.focus();
    expect(document.activeElement).toBe(gtinInput);

    // ۲۰ بسته‌ی متوالی در حالی که فرم دستی باز و نیمه‌پر است
    for (let i = 1; i <= 20; i++) await scan(raw(i));

    expect(rows()).toHaveLength(20);
    expect(screen.getByPlaceholderText("GTIN")).toBe(gtinInput); // همان نود DOM (بازسازی نشده)
    expect(gtinInput.value).toBe("0626015460");
    expect(lotInput.value).toBe("L-12");
    expect(document.activeElement).toBe(gtinInput);

    // GTIN/EXP/LOT درست نمایش داده می‌شود، UID نه
    const first = rows()[0] as HTMLElement;
    expect(first.querySelector('[data-field="gtin"]')!.textContent).toBe("06260154601124");
    expect(first.querySelector('[data-field="exp"]')!.textContent).toBe("280606");
    expect(first.querySelector('[data-field="lot"]')!.textContent).toBe("2600001");
    expect(document.body.textContent).not.toContain(serial(1));
    expect(within(first).getByText("استامینوفن ۵۰۰ میلی‌گرم")).toBeTruthy();

    // ادامه‌ی ویرایش دستی و ثبت
    fireEvent.change(gtinInput, { target: { value: "06260574300867" } });
    fireEvent.click(screen.getByText("افزودن ردیف"));
    expect(rows()).toHaveLength(21);
    const last = rows()[20] as HTMLElement;
    expect(last.querySelector('[data-field="lot"]')!.textContent).toBe("L-12");
    expect(last.querySelector('[data-field="exp"]')!.textContent).toBe("—");
    expect(within(last).getByText("کالا در جدول محصولات پیدا نشد")).toBeTruthy();

    // ذخیره‌ی مداوم: بدون زدن «پایان»، همه‌ی ردیف‌ها در IndexedDB هستند
    await waitFor(async () => expect((await repos.invoices.get(id))?.items).toHaveLength(21));
    const saved = (await repos.invoices.get(id))!;
    expect(saved.items.map((i) => i.position)).toEqual(Array.from({ length: 21 }, (_, i) => i + 1));
    expect(JSON.stringify(saved)).not.toMatch(/uid|100000000000000000/i);
  });

  it("بارکد نامعتبر: ردیف نمی‌سازد، پیام می‌دهد و اسکن بعدی ادامه می‌یابد", async () => {
    const { repos, id } = await openInvoice();
    await scan(raw(1));
    await scan("0106260154601125"); // رقم کنترل غلط
    expect(rows()).toHaveLength(1);
    expect(screen.getByText(/ردیفی ثبت نشد/)).toBeTruthy();
    await scan("hello");
    expect(rows()).toHaveLength(1);
    await scan(raw(2));
    expect(rows()).toHaveLength(2);
    await waitFor(async () => expect((await repos.invoices.get(id))?.items).toHaveLength(2));
  });

  it("ورود دستی بدون GTIN یا با GTIN نامعتبر رد می‌شود", async () => {
    await openInvoice();
    fireEvent.click(await screen.findByText("ردیف دستی"));
    fireEvent.click(screen.getByText("افزودن ردیف"));
    expect(screen.getByRole("alert").textContent).toContain("GTIN الزامی است");
    fireEvent.change(screen.getByPlaceholderText("GTIN"), { target: { value: "1234" } });
    fireEvent.click(screen.getByText("افزودن ردیف"));
    expect(rows()).toHaveLength(0);
  });

  it("ردیف‌های کاملاً مشابه تجمیع نمی‌شوند", async () => {
    await openInvoice();
    fireEvent.click(await screen.findByText("ردیف دستی"));
    for (let i = 0; i < 3; i++) {
      fireEvent.change(screen.getByPlaceholderText("GTIN"), { target: { value: "06260154601124" } });
      fireEvent.change(screen.getByPlaceholderText("LOT"), { target: { value: "X" } });
      fireEvent.click(screen.getByText("افزودن ردیف"));
    }
    expect(rows()).toHaveLength(3);
  });

  it("ویرایش رکورد در مودال ذخیره می‌شود و بستن بدون ذخیره تغییری اعمال نمی‌کند", async () => {
    const { repos, id } = await openInvoice();
    await scan(raw(1));
    const row = rows()[0] as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: /عملیات ردیف/ }));
    let dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox", { name: "LOT" }), { target: { value: "NEW-LOT" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "ذخیره تغییرات" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((rows()[0] as HTMLElement).querySelector('[data-field="lot"]')?.textContent).toBe("NEW-LOT");
    await waitFor(async () => expect((await repos.invoices.get(id))?.items[0].lot).toBe("NEW-LOT"));

    fireEvent.click(within(rows()[0] as HTMLElement).getByRole("button", { name: /عملیات ردیف/ }));
    dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByRole("button", { name: "انصراف" })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "ذخیره تغییرات" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "حذف رکورد" })).toBeTruthy();
    fireEvent.change(within(dialog).getByRole("textbox", { name: "LOT" }), { target: { value: "DISCARDED-CLOSE" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "بستن" }));
    expect((rows()[0] as HTMLElement).querySelector('[data-field="lot"]')?.textContent).toBe("NEW-LOT");
    expect((await repos.invoices.get(id))?.items[0].lot).toBe("NEW-LOT");

    fireEvent.click(within(rows()[0] as HTMLElement).getByRole("button", { name: /عملیات ردیف/ }));
    dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox", { name: "LOT" }), { target: { value: "DISCARDED-OUTSIDE" } });
    const overlay = dialog.parentElement!;
    fireEvent.mouseDown(overlay, { target: overlay });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((await repos.invoices.get(id))?.items[0].lot).toBe("NEW-LOT");

    fireEvent.click(within(rows()[0] as HTMLElement).getByRole("button", { name: /عملیات ردیف/ }));
    dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox", { name: "LOT" }), { target: { value: "DISCARDED-ESCAPE" } });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((rows()[0] as HTMLElement).querySelector('[data-field="lot"]')?.textContent).toBe("NEW-LOT");
    expect((await repos.invoices.get(id))?.items[0].lot).toBe("NEW-LOT");
  });

  it("نمایش شماره ردیف همیشه با ارقام لاتین است", async () => {
    await openInvoice();
    await scan(raw(1));
    const row = rows()[0] as HTMLElement;
    expect(within(row).getByRole("button", { name: "انتقال ردیف 1 به بالا" })).toBeTruthy();
    expect(within(row).queryByRole("button", { name: "انتقال ردیف ۱ به بالا" })).toBeNull();
    expect(row.querySelector("[data-row-number]")?.textContent).toBe("1");
  });

  it("فلش‌ها ترتیب واقعی را یک‌به‌یک تغییر می‌دهند، ابتدا/انتها را محدود می‌کنند و پس از بازگشایی حفظ می‌شوند", async () => {
    const { repos, id } = await openInvoice();
    await scan(raw(1));
    await scan(raw(2));
    await scan(raw(3));

    const row = (index: number) => rows()[index] as HTMLElement;
    const expectRowNumbers = () => expect([...rows()].map((element) => element.querySelector("[data-row-number]")?.textContent)).toEqual(["1", "2", "3"]);
    const moveUp = (index: number) => within(row(index)).getByRole("button", { name: /به بالا/ });
    const moveDown = (index: number) => within(row(index)).getByRole("button", { name: /به پایین/ });
    expect((moveUp(0) as HTMLButtonElement).disabled).toBe(true);
    expect((moveDown(2) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(moveUp(2));
    expect(row(1).querySelector('[data-field="lot"]')?.textContent).toBe("2600003");
    expectRowNumbers();
    fireEvent.click(moveUp(1));
    expect(row(0).querySelector('[data-field="lot"]')?.textContent).toBe("2600003");
    expectRowNumbers();
    expect((moveUp(0) as HTMLButtonElement).disabled).toBe(true);
    expect((moveDown(2) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(moveDown(0));
    expect(row(0).querySelector('[data-field="lot"]')?.textContent).toBe("2600001");
    expect(row(1).querySelector('[data-field="lot"]')?.textContent).toBe("2600003");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(async () => {
      expect((await repos.invoices.get(id))?.items.map((item) => item.lot)).toEqual(["2600001", "2600003", "2600002"]);
    });

    // Reload-style remount: the order is reconstructed from IndexedDB.
    cleanup();
    render(<InvoicePage id={id} autoScan />);
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(row(0).querySelector('[data-field="lot"]')?.textContent).toBe("2600001");
    expect(row(1).querySelector('[data-field="lot"]')?.textContent).toBe("2600003");
    expect(row(2).querySelector('[data-field="lot"]')?.textContent).toBe("2600002");

    // حذف از مودال پس از جابه‌جایی نیز ردیف و موقعیت‌ها را درست نگه می‌دارد.
    fireEvent.click(within(row(0)).getByRole("button", { name: /عملیات ردیف/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "حذف رکورد" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "حذف رکورد" }));
    await waitFor(async () => {
      const saved = await repos.invoices.get(id);
      expect(saved?.items.map((item) => item.lot)).toEqual(["2600003", "2600002"]);
      expect(saved?.items.map((item) => item.position)).toEqual([1, 2]);
    });
  });
});
